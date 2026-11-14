import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, prisma } from '@maoleaw/db';
import {
  aggregateResults,
  checkAnswers,
  type AdminSurveyDto,
  type AdminSurveyListItemDto,
  type AdminSurveyResultsDto,
  type MySurveySummaryDto,
  type NormalizedAnswer,
  type SurveyForMemberDto,
  type SurveyInput,
  type SurveyQuestionDto,
  type SurveyResponseInput,
} from '@maoleaw/shared';
import { LineService } from '../auth/line.service';
import { quotaAllows } from '../bills/auto-remind';
import { SurveyImagesService } from './survey-images.service';
import { SurveyPushService } from './survey-push.service';

const withQuestions = {
  event: { select: { id: true, name: true } },
  questions: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } },
  _count: { select: { responses: true, recipients: true } },
} satisfies Prisma.SurveyInclude;
type FullSurvey = Prisma.SurveyGetPayload<{ include: typeof withQuestions }>;

/** Registered, reachable members — guests have no LINE, banned/unregistered are out. */
const reachable = { isGuest: false, banned: false, customName: { not: '' } } satisfies Prisma.MemberWhereInput;

function displayName(m: { customName: string; lineDisplayName: string }) {
  return m.customName || m.lineDisplayName;
}

function isAnswerable(s: { status: string; closesAt: Date | null }, now = new Date()) {
  return s.status === 'OPEN' && (!s.closesAt || s.closesAt > now);
}

@Injectable()
export class SurveysService {
  constructor(
    private readonly images: SurveyImagesService,
    private readonly push: SurveyPushService,
    private readonly line: LineService,
  ) {}

  /* ------------------------------------------------------------------ mapping */

  private questionDtos(s: FullSurvey): SurveyQuestionDto[] {
    return s.questions.map((q) => ({
      id: q.id,
      type: q.type,
      title: q.title,
      description: q.description,
      imagePath: q.imagePath,
      imageUrl: this.images.url(q.imagePath),
      required: q.required,
      minSelect: q.minSelect,
      maxSelect: q.maxSelect,
      options: q.options.map((o) => ({
        id: o.id,
        label: o.label,
        imagePath: o.imagePath,
        imageUrl: this.images.url(o.imagePath),
      })),
    }));
  }

  private adminDto(s: FullSurvey): AdminSurveyDto {
    return {
      id: s.id,
      eventId: s.eventId,
      eventName: s.event.name,
      title: s.title,
      description: s.description,
      status: s.status,
      audience: s.audience,
      selectedMemberIds: s.selectedMemberIds,
      anonymous: s.anonymous,
      showResults: s.showResults,
      closesAt: s.closesAt?.toISOString() ?? null,
      sentAt: s.sentAt?.toISOString() ?? null,
      editable: s.status !== 'CLOSED' && s._count.responses === 0,
      responseCount: s._count.responses,
      questions: this.questionDtos(s),
    };
  }

  private async load(id: string) {
    const s = await prisma.survey.findFirst({ where: { id, deletedAt: null }, include: withQuestions });
    if (!s) throw new NotFoundException('ไม่พบแบบสอบถามนี้');
    return s;
  }

  private questionsCreate(input: SurveyInput['questions']) {
    return input.map((q, i) => {
      const choice = q.type === 'SINGLE' || q.type === 'MULTI';
      return {
        sortOrder: i,
        type: q.type,
        title: q.title.trim(),
        description: q.description?.trim() || null,
        imagePath: q.imagePath || null,
        required: q.required ?? true,
        minSelect: q.type === 'MULTI' ? (q.minSelect ?? null) : null,
        maxSelect: q.type === 'MULTI' ? (q.maxSelect ?? null) : null,
        options: {
          create: choice
            ? (q.options ?? []).map((o, j) => ({ sortOrder: j, label: o.label.trim(), imagePath: o.imagePath || null }))
            : [],
        },
      };
    });
  }

  /* -------------------------------------------------------------------- admin */

  async listForEvent(eventId: string): Promise<AdminSurveyListItemDto[]> {
    const rows = await prisma.survey.findMany({
      where: { eventId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { questions: true, responses: true, recipients: true } } },
    });
    return rows.map((s) => ({
      id: s.id,
      title: s.title,
      status: s.status,
      audience: s.audience,
      questionCount: s._count.questions,
      recipientCount: s._count.recipients,
      responseCount: s._count.responses,
      closesAt: s.closesAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  async getAdmin(id: string) {
    return this.adminDto(await this.load(id));
  }

  async create(eventId: string, input: SurveyInput) {
    const event = await prisma.event.findFirst({ where: { id: eventId, deletedAt: null } });
    if (!event) throw new NotFoundException('ไม่พบงานนี้');
    const s = await prisma.survey.create({
      data: {
        eventId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        audience: input.audience,
        selectedMemberIds: input.audience === 'SELECTED' ? (input.selectedMemberIds ?? []) : [],
        anonymous: input.anonymous ?? false,
        showResults: input.showResults ?? false,
        closesAt: input.closesAt ? new Date(input.closesAt) : null,
        questions: { create: this.questionsCreate(input.questions) },
      },
    });
    return this.getAdmin(s.id);
  }

  /**
   * Draft: everything changes. Sent: audience is fixed (recipients were snapshotted).
   * Once anyone has answered, only title/description/deadline/result sharing can change —
   * and anonymity can't be switched off, so names stay hidden from earlier respondents.
   */
  async update(id: string, input: SurveyInput) {
    const s = await this.load(id);
    if (s.status === 'CLOSED') throw new ConflictException('ปิดรับแล้ว เปิดรับใหม่ก่อนถึงจะแก้ได้');
    const base = {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      closesAt: input.closesAt ? new Date(input.closesAt) : null,
      showResults: input.showResults ?? false,
    };
    if (s._count.responses > 0) {
      await prisma.survey.update({ where: { id }, data: { ...base, anonymous: s.anonymous || (input.anonymous ?? false) } });
      return this.getAdmin(id);
    }
    await prisma.$transaction(async (tx) => {
      await tx.surveyQuestion.deleteMany({ where: { surveyId: id } });
      await tx.survey.update({
        where: { id },
        data: {
          ...base,
          anonymous: input.anonymous ?? false,
          ...(s.status === 'DRAFT' && {
            audience: input.audience,
            selectedMemberIds: input.audience === 'SELECTED' ? (input.selectedMemberIds ?? []) : [],
          }),
          questions: { create: this.questionsCreate(input.questions) },
        },
      });
    });
    return this.getAdmin(id);
  }

  async remove(id: string) {
    await this.load(id);
    await prisma.survey.update({ where: { id }, data: { deletedAt: new Date() } });
    return { removed: true };
  }

  private async resolveRecipients(s: FullSurvey) {
    if (s.audience === 'ATTENDEES') {
      const subs = await prisma.submission.findMany({
        where: { eventId: s.eventId, member: reachable },
        select: { member: { select: { id: true, lineUserId: true } } },
      });
      return subs.map((x) => x.member);
    }
    return prisma.member.findMany({
      where: { ...reachable, ...(s.audience === 'SELECTED' && { id: { in: s.selectedMemberIds } }) },
      select: { id: true, lineUserId: true },
    });
  }

  private async assertQuota(count: number) {
    const quota = await this.line.getPushQuota();
    if (!quotaAllows(quota, count)) {
      const left = quota.limit === null ? 0 : Math.max(0, quota.limit - quota.used);
      throw new ConflictException(`โควต้า LINE เดือนนี้เหลือ ${left} ข้อความ ไม่พอส่ง ${count} คน`);
    }
  }

  private card(s: FullSurvey) {
    return {
      surveyId: s.id,
      eventId: s.eventId,
      eventName: s.event.name,
      title: s.title,
      questionCount: s.questions.length,
      closesAt: s.closesAt,
    };
  }

  /** Snapshots who's asked, opens the survey, and optionally pushes the invite card. */
  async send(id: string, notify: boolean) {
    const s = await this.load(id);
    if (s.status !== 'DRAFT') throw new ConflictException('แบบสอบถามนี้ส่งไปแล้ว');
    const people = await this.resolveRecipients(s);
    if (people.length === 0) throw new BadRequestException('ไม่มีคนที่จะถาม (แขกที่ไม่มี LINE จะถูกข้ามไป)');
    if (notify) await this.assertQuota(people.length);

    await prisma.$transaction([
      prisma.surveyRecipient.createMany({ data: people.map((p) => ({ surveyId: id, memberId: p.id })), skipDuplicates: true }),
      prisma.survey.update({ where: { id }, data: { status: 'OPEN', sentAt: new Date() } }),
    ]);

    let pushed = 0;
    let failed = 0;
    if (notify) {
      const r = await this.push.send('invite', this.card(s), people.map((p) => p.lineUserId));
      pushed = r.sent;
      failed = r.failed;
      const delivered = new Set(r.delivered);
      await prisma.surveyRecipient.updateMany({
        where: { surveyId: id, memberId: { in: people.filter((p) => delivered.has(p.lineUserId)).map((p) => p.id) } },
        data: { notifiedAt: new Date() },
      });
    }
    return { recipients: people.length, pushed, failed };
  }

  async close(id: string) {
    const s = await this.load(id);
    if (s.status !== 'OPEN') throw new ConflictException('ปิดได้เฉพาะแบบสอบถามที่เปิดรับอยู่');
    await prisma.survey.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } });
    return this.getAdmin(id);
  }

  async reopen(id: string) {
    const s = await this.load(id);
    if (s.status !== 'CLOSED') throw new ConflictException('เปิดรับใหม่ได้เฉพาะแบบสอบถามที่ปิดแล้ว');
    const pastDeadline = s.closesAt && s.closesAt <= new Date();
    await prisma.survey.update({
      where: { id },
      data: { status: 'OPEN', closedAt: null, ...(pastDeadline && { closesAt: null }) },
    });
    return this.getAdmin(id);
  }

  /** Pushes the reminder card to everyone asked who hasn't answered yet. */
  async remind(id: string) {
    const s = await this.load(id);
    if (!isAnswerable(s)) throw new ConflictException('ทวงได้เฉพาะแบบสอบถามที่ยังเปิดรับอยู่');
    const pending = await prisma.surveyRecipient.findMany({
      where: { surveyId: id, member: { ...reachable, surveyResponses: { none: { surveyId: id } } } },
      select: { memberId: true, member: { select: { lineUserId: true } } },
    });
    if (pending.length === 0) return { sent: 0, failed: 0 };
    await this.assertQuota(pending.length);
    const r = await this.push.send('reminder', this.card(s), pending.map((p) => p.member.lineUserId));
    await prisma.surveyRecipient.updateMany({
      where: { surveyId: id, memberId: { in: pending.map((p) => p.memberId) } },
      data: { remindedAt: new Date() },
    });
    return { sent: r.sent, failed: r.failed };
  }

  async uploadImage(file: { buffer: Buffer; mimetype: string }) {
    const path = await this.images.upload(file.buffer, file.mimetype);
    return { path, url: this.images.url(path) };
  }

  async results(id: string): Promise<AdminSurveyResultsDto> {
    const s = await this.load(id);
    const [recipients, responses] = await Promise.all([
      prisma.surveyRecipient.findMany({
        where: { surveyId: id },
        include: { member: { select: { id: true, customName: true, lineDisplayName: true } } },
      }),
      prisma.surveyResponse.findMany({
        where: { surveyId: id },
        orderBy: { submittedAt: 'asc' },
        include: { member: { select: { customName: true, lineDisplayName: true } } },
      }),
    ]);
    const answeredAt = new Map(responses.map((r) => [r.memberId, r.updatedAt.toISOString()]));
    const parsed = responses.map((r) => ({
      name: s.anonymous ? null : displayName(r.member),
      submittedAt: r.updatedAt.toISOString(),
      answers: r.answers as unknown as NormalizedAnswer[],
    }));
    return {
      survey: this.adminDto(s),
      recipients: recipients
        .map((r) => ({
          memberId: r.memberId,
          name: displayName(r.member),
          answered: answeredAt.has(r.memberId),
          answeredAt: answeredAt.get(r.memberId) ?? null,
        }))
        .sort((a, b) => Number(a.answered) - Number(b.answered) || a.name.localeCompare(b.name, 'th')),
      results: aggregateResults(s.questions, parsed),
      rows: s.anonymous ? [] : parsed.map((p) => ({ name: p.name!, submittedAt: p.submittedAt, answers: p.answers })),
    };
  }

  /* ------------------------------------------------------------------- member */

  private summary(
    s: { id: string; eventId: string; title: string; status: 'DRAFT' | 'OPEN' | 'CLOSED'; closesAt: Date | null; event: { name: string }; _count: { questions: number } },
    answered: boolean,
  ): MySurveySummaryDto {
    const closed = s.status === 'CLOSED' || (!!s.closesAt && s.closesAt <= new Date());
    return {
      id: s.id,
      eventId: s.eventId,
      eventName: s.event.name,
      title: s.title,
      status: closed ? 'CLOSED' : s.status,
      closesAt: s.closesAt?.toISOString() ?? null,
      answered,
      questionCount: s._count.questions,
    };
  }

  private memberSurveys(memberId: string, where: Prisma.SurveyWhereInput) {
    return prisma.survey.findMany({
      where: { deletedAt: null, status: { in: ['OPEN', 'CLOSED'] }, recipients: { some: { memberId } }, ...where },
      orderBy: { sentAt: 'desc' },
      include: {
        event: { select: { name: true } },
        _count: { select: { questions: true } },
        responses: { where: { memberId }, select: { id: true } },
      },
    });
  }

  /** Surveys sent to me in one event (event page banners). */
  async listForMember(eventId: string, memberId: string) {
    const rows = await this.memberSurveys(memberId, { eventId });
    return rows.map((s) => this.summary(s, s.responses.length > 0));
  }

  /** Open surveys I still have to answer, across events (bot, badges). */
  async listPending(memberId: string) {
    const now = new Date();
    const rows = await this.memberSurveys(memberId, {
      status: 'OPEN',
      OR: [{ closesAt: null }, { closesAt: { gt: now } }],
      responses: { none: { memberId } },
    });
    return rows.map((s) => this.summary(s, false));
  }

  private async loadForMember(id: string, memberId: string) {
    const s = await prisma.survey.findFirst({
      where: { id, deletedAt: null, status: { in: ['OPEN', 'CLOSED'] } },
      include: { ...withQuestions, recipients: { where: { memberId }, select: { memberId: true } } },
    });
    if (!s) throw new NotFoundException('ไม่พบแบบสอบถามนี้');
    if (s.recipients.length === 0) throw new ForbiddenException('แบบสอบถามนี้ไม่ได้ส่งถึงคุณ');
    return s;
  }

  async getForMember(id: string, memberId: string): Promise<SurveyForMemberDto> {
    const s = await this.loadForMember(id, memberId);
    const mine = await prisma.surveyResponse.findUnique({ where: { surveyId_memberId: { surveyId: id, memberId } } });
    let results: SurveyForMemberDto['results'] = null;
    let respondentCount: number | null = null;
    if (s.showResults && mine) {
      const all = await prisma.surveyResponse.findMany({ where: { surveyId: id }, select: { answers: true } });
      // Members see totals only — never who wrote what.
      results = aggregateResults(
        s.questions,
        all.map((r) => ({ name: null, answers: r.answers as unknown as NormalizedAnswer[] })),
      );
      respondentCount = all.length;
    }
    return {
      id: s.id,
      eventId: s.eventId,
      eventName: s.event.name,
      title: s.title,
      description: s.description,
      status: s.status,
      closesAt: s.closesAt?.toISOString() ?? null,
      anonymous: s.anonymous,
      canAnswer: isAnswerable(s),
      questions: this.questionDtos(s),
      myAnswers: mine ? (mine.answers as unknown as NormalizedAnswer[]) : null,
      results,
      respondentCount,
    };
  }

  async submit(id: string, memberId: string, input: SurveyResponseInput) {
    const s = await this.loadForMember(id, memberId);
    if (!isAnswerable(s)) throw new ConflictException('แบบสอบถามนี้ปิดรับคำตอบแล้ว');
    const check = checkAnswers(s.questions, input.answers);
    if (!check.ok) {
      const q = s.questions.find((x) => x.id === check.questionId);
      throw new BadRequestException(q ? `ข้อ "${q.title}": ${check.error}` : check.error);
    }
    const answers = check.answers as unknown as Prisma.InputJsonValue;
    await prisma.surveyResponse.upsert({
      where: { surveyId_memberId: { surveyId: id, memberId } },
      update: { answers },
      create: { surveyId: id, memberId, answers },
    });
    return this.getForMember(id, memberId);
  }
}
