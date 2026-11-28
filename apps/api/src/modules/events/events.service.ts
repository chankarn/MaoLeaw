// File: apps/api/src/modules/events/events.service.ts
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@maoleaw/db';
import { lineNameHint } from '@maoleaw/shared';
import type {
  BillStatus,
  AttendeeDto,
  CreateEventInput,
  DrinkChoice,
  EventDetailDto,
  EventListItemDto,
  EventStatsDto,
  UpdateEventInput,
} from '@maoleaw/shared';

@Injectable()
export class EventsService {
  async listActive(memberId: string): Promise<EventListItemDto[]> {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const events = await prisma.event.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        eventDate: { gte: yesterday },
      },
      orderBy: { eventDate: 'asc' },
      include: {
        _count: { select: { submissions: true } },
        submissions: { where: { memberId }, select: { id: true } },
        bill: { select: { status: true } },
      },
    });

    return events.map((e) => ({
      id: e.id,
      name: e.name,
      venue: e.venue,
      eventDate: e.eventDate.toISOString(),
      status: e.status,
      attendeeCount: e._count.submissions,
      hasSubmitted: e.submissions.length > 0,
      hasBill: isBillVisible(e.bill),
    }));
  }

  async listMine(memberId: string): Promise<EventListItemDto[]> {
    const events = await prisma.event.findMany({
      where: {
        deletedAt: null,
        submissions: { some: { memberId } },
      },
      orderBy: { eventDate: 'desc' },
      include: {
        _count: { select: { submissions: true } },
        submissions: { where: { memberId }, select: { id: true } },
        bill: { select: { status: true } },
      },
    });

    return events.map((e) => ({
      id: e.id,
      name: e.name,
      venue: e.venue,
      eventDate: e.eventDate.toISOString(),
      status: e.status,
      attendeeCount: e._count.submissions,
      hasSubmitted: e.submissions.length > 0,
      hasBill: isBillVisible(e.bill),
    }));
  }

  async getDetail(eventId: string, memberId: string): Promise<EventDetailDto> {
    const event = await prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        submissions: {
          orderBy: { createdAt: 'asc' },
          include: {
            member: {
              select: {
                id: true,
                customName: true,
                lineDisplayName: true,
                linePictureUrl: true,
                isGuest: true,
              },
            },
          },
        },
        bill: { select: { id: true, status: true } },
      },
    });

    if (!event) throw new NotFoundException('ไม่พบงานนี้ (อาจถูกลบไปแล้ว)');

    const attendees: AttendeeDto[] = event.submissions.map((s) => {
      const name = s.nameSnapshot || s.member.customName || s.member.lineDisplayName;
      return {
        memberId: s.memberId,
        name,
        lineName: lineNameHint(name, s.member.lineDisplayName, s.member.isGuest),
        pictureUrl: s.member.linePictureUrl,
        drinkChoice: s.drinkChoice,
        isMe: s.memberId === memberId,
      };
    });

    const stats = this.computeStats(event.submissions.map((s) => s.drinkChoice));

    const mySub = event.submissions.find((s) => s.memberId === memberId);

    return {
      event: {
        id: event.id,
        name: event.name,
        venue: event.venue,
        eventDate: event.eventDate.toISOString(),
        status: event.status,
        isPast: event.eventDate.getTime() < Date.now(),
        hasBill: isBillVisible(event.bill),
        billClosed: event.bill?.status === 'CLOSED',
        billLocked: event.bill?.status === 'SENT' || event.bill?.status === 'CLOSED',
      },
      stats,
      attendees,
      mySubmission: mySub
        ? {
            id: mySub.id,
            nameSnapshot: mySub.nameSnapshot,
            drinkChoice: mySub.drinkChoice,
            updatedAt: mySub.updatedAt.toISOString(),
          }
        : null,
    };
  }

  async createAdmin(adminId: string, input: CreateEventInput) {
    return prisma.event.create({
      data: {
        name: input.name,
        venue: input.venue,
        eventDate: new Date(input.eventDate),
        status: input.status ?? 'ACTIVE',
        createdById: adminId,
      },
    });
  }

  async updateAdmin(eventId: string, input: UpdateEventInput) {
    return prisma.event.update({
      where: { id: eventId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.venue !== undefined && { venue: input.venue }),
        ...(input.eventDate !== undefined && { eventDate: new Date(input.eventDate) }),
        ...(input.status !== undefined && { status: input.status }),
      },
    });
  }

  async getRawAdmin(eventId: string) {
    const ev = await prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: { _count: { select: { submissions: true } } },
    });
    if (!ev) throw new NotFoundException('ไม่พบงานนี้ (อาจถูกลบไปแล้ว)');
    return {
      id: ev.id,
      name: ev.name,
      venue: ev.venue,
      eventDate: ev.eventDate.toISOString(),
      status: ev.status,
      attendeeCount: ev._count.submissions,
      createdAt: ev.createdAt.toISOString(),
    };
  }

  async deleteAdmin(eventId: string) {
    const ev = await prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: { bill: true },
    });
    if (!ev) throw new NotFoundException('ไม่พบงานนี้ (อาจถูกลบไปแล้ว)');
    if (ev.bill && !ev.bill.deletedAt) {
      throw new ConflictException('งานนี้มีบิลอยู่ ลบบิลก่อนแล้วค่อยลบงาน');
    }
    return prisma.event.update({ where: { id: eventId }, data: { deletedAt: new Date() } });
  }

  async listAdmin(opts: { page: number; limit: number; status?: string; search?: string }) {
    const where = {
      deletedAt: null,
      ...(opts.status && { status: opts.status as never }),
      ...(opts.search && {
        OR: [
          { name: { contains: opts.search, mode: 'insensitive' as const } },
          { venue: { contains: opts.search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      prisma.event.findMany({
        where,
        orderBy: { eventDate: 'desc' },
        skip: (opts.page - 1) * opts.limit,
        take: opts.limit,
        include: { _count: { select: { submissions: true } }, bill: { select: { id: true } } },
      }),
      prisma.event.count({ where }),
    ]);

    return {
      items: items.map((e) => ({
        id: e.id,
        name: e.name,
        venue: e.venue,
        eventDate: e.eventDate.toISOString(),
        status: e.status,
        attendeeCount: e._count.submissions,
        hasBill: e.bill !== null,
      })),
      page: opts.page,
      limit: opts.limit,
      total,
    };
  }

  async listOptionsForBill() {
    return prisma.event.findMany({
      where: { deletedAt: null, bill: null },
      orderBy: { eventDate: 'desc' },
      select: { id: true, name: true, eventDate: true },
    });
  }

  async listAttendees(eventId: string) {
    const event = await prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        submissions: {
          include: {
            member: {
              select: { id: true, customName: true, lineDisplayName: true, isGuest: true },
            },
          },
        },
      },
    });
    if (!event) throw new NotFoundException('ไม่พบงานนี้ (อาจถูกลบไปแล้ว)');
    return event.submissions.map((s) => {
      const name = s.nameSnapshot || s.member.customName || s.member.lineDisplayName;
      return {
        memberId: s.memberId,
        name,
        lineName: lineNameHint(name, s.member.lineDisplayName, s.member.isGuest),
        drinkChoice: s.drinkChoice,
        isGuest: s.member.isGuest,
      };
    });
  }

  private computeStats(choices: DrinkChoice[]): EventStatsDto {
    const total = choices.length;
    const liquor = choices.filter((c) => c === 'LIQUOR').length;
    const beer = choices.filter((c) => c === 'BEER').length;
    const none = choices.filter((c) => c === 'NONE').length;
    const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
    return {
      total,
      liquor: { count: liquor, percent: pct(liquor) },
      beer: { count: beer, percent: pct(beer) },
      none: { count: none, percent: pct(none) },
    };
  }
}

/** Members only see a bill once it is sent — DRAFT amounts can still change. */
function isBillVisible(bill: { status: BillStatus } | null): boolean {
  return bill !== null && bill.status !== 'DRAFT';
}
