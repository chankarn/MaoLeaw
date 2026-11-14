// Event surveys: input schemas, answer validation and result aggregation. Pure — shared by
// the API (authoritative checks) and the LIFF form (instant feedback).
import { z } from 'zod';

export const SURVEY_LIMITS = {
  title: 200,
  description: 1000,
  questionTitle: 300,
  optionLabel: 200,
  shortAnswer: 200,
  longAnswer: 2000,
  questions: 30,
  options: 20,
  recipients: 500,
} as const;

export type SurveyStatus = 'DRAFT' | 'OPEN' | 'CLOSED';
export type SurveyAudience = 'ATTENDEES' | 'SELECTED' | 'ALL_MEMBERS';
export type SurveyQuestionType = 'SHORT' | 'LONG' | 'SINGLE' | 'MULTI';

export const surveyAudienceSchema = z.enum(['ATTENDEES', 'SELECTED', 'ALL_MEMBERS']);
export const surveyQuestionTypeSchema = z.enum(['SHORT', 'LONG', 'SINGLE', 'MULTI']);

const imagePath = z.string().trim().max(300).nullable().optional();

export const surveyOptionInputSchema = z.object({
  label: z.string().trim().min(1, 'ใส่ข้อความตัวเลือก').max(SURVEY_LIMITS.optionLabel),
  imagePath,
});

export const surveyQuestionInputSchema = z
  .object({
    type: surveyQuestionTypeSchema,
    title: z.string().trim().min(1, 'ใส่คำถาม').max(SURVEY_LIMITS.questionTitle),
    description: z.string().trim().max(SURVEY_LIMITS.description).nullable().optional(),
    imagePath,
    required: z.boolean().default(true),
    minSelect: z.number().int().min(0).nullable().optional(),
    maxSelect: z.number().int().min(1).nullable().optional(),
    options: z.array(surveyOptionInputSchema).max(SURVEY_LIMITS.options).default([]),
  })
  .superRefine((q, ctx) => {
    const choice = q.type === 'SINGLE' || q.type === 'MULTI';
    if (choice && q.options.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'คำถามแบบเลือกต้องมีอย่างน้อย 2 ตัวเลือก' });
    }
    if (!choice && q.options.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'คำถามแบบพิมพ์ตอบไม่มีตัวเลือก' });
    }
    if (q.type === 'MULTI') {
      const min = q.minSelect ?? 0;
      const max = q.maxSelect ?? q.options.length;
      if (min > max || max > q.options.length) {
        ctx.addIssue({ code: 'custom', path: ['maxSelect'], message: 'จำนวนที่เลือกได้ไม่สมเหตุสมผล' });
      }
    }
  });

export const surveyInputSchema = z
  .object({
    title: z.string().trim().min(1, 'ใส่ชื่อแบบสอบถาม').max(SURVEY_LIMITS.title),
    description: z.string().trim().max(SURVEY_LIMITS.description).nullable().optional(),
    audience: surveyAudienceSchema,
    selectedMemberIds: z.array(z.string().uuid()).max(SURVEY_LIMITS.recipients).default([]),
    anonymous: z.boolean().default(false),
    showResults: z.boolean().default(false),
    closesAt: z.string().datetime().nullable().optional(),
    questions: z.array(surveyQuestionInputSchema).min(1, 'ต้องมีอย่างน้อย 1 คำถาม').max(SURVEY_LIMITS.questions),
  })
  .superRefine((s, ctx) => {
    if (s.audience === 'SELECTED' && s.selectedMemberIds.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['selectedMemberIds'], message: 'เลือกคนที่จะถามอย่างน้อย 1 คน' });
    }
  });
export type SurveyInput = z.input<typeof surveyInputSchema>;
export type SurveyQuestionInput = z.input<typeof surveyQuestionInputSchema>;

export const surveyResponseSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        text: z.string().max(SURVEY_LIMITS.longAnswer).nullable().optional(),
        optionIds: z.array(z.string().uuid()).max(SURVEY_LIMITS.options).optional(),
      }),
    )
    .max(SURVEY_LIMITS.questions),
});
export type SurveyResponseInput = z.infer<typeof surveyResponseSchema>;

export const sendSurveySchema = z.object({ notify: z.boolean().default(false) });

/* ------------------------------------------------------------------ validation */

export interface ValidatableQuestion {
  id: string;
  type: SurveyQuestionType;
  required: boolean;
  minSelect?: number | null;
  maxSelect?: number | null;
  options: { id: string }[];
}

export interface NormalizedAnswer {
  questionId: string;
  text: string | null;
  optionIds: string[];
}

export type AnswerCheck =
  | { ok: true; answers: NormalizedAnswer[] }
  | { ok: false; questionId: string | null; error: string };

/**
 * Checks a member's answers against the questions and normalizes them (trimmed text,
 * de-duplicated option ids, blank optional answers dropped).
 */
export function checkAnswers(
  questions: ValidatableQuestion[],
  input: SurveyResponseInput['answers'],
): AnswerCheck {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const given = new Map<string, (typeof input)[number]>();
  for (const a of input) {
    if (!byId.has(a.questionId)) return { ok: false, questionId: a.questionId, error: 'มีคำตอบของคำถามที่ไม่มีอยู่' };
    given.set(a.questionId, a);
  }

  const out: NormalizedAnswer[] = [];
  for (const q of questions) {
    const a = given.get(q.id);
    if (q.type === 'SHORT' || q.type === 'LONG') {
      const text = (a?.text ?? '').trim();
      const max = q.type === 'SHORT' ? SURVEY_LIMITS.shortAnswer : SURVEY_LIMITS.longAnswer;
      if (!text) {
        if (q.required) return { ok: false, questionId: q.id, error: 'ข้อนี้ต้องตอบ' };
        continue;
      }
      if (text.length > max) return { ok: false, questionId: q.id, error: `ตอบได้ไม่เกิน ${max} ตัวอักษร` };
      out.push({ questionId: q.id, text, optionIds: [] });
      continue;
    }

    const valid = new Set(q.options.map((o) => o.id));
    const ids = [...new Set(a?.optionIds ?? [])];
    if (ids.some((id) => !valid.has(id))) return { ok: false, questionId: q.id, error: 'ตัวเลือกไม่ถูกต้อง' };
    if (ids.length === 0) {
      if (q.required) return { ok: false, questionId: q.id, error: 'ข้อนี้ต้องตอบ' };
      continue;
    }
    if (q.type === 'SINGLE' && ids.length > 1) return { ok: false, questionId: q.id, error: 'เลือกได้ข้อเดียว' };
    if (q.type === 'MULTI') {
      const min = Math.max(q.minSelect ?? 0, 1);
      const max = q.maxSelect ?? q.options.length;
      if (ids.length < min) return { ok: false, questionId: q.id, error: `เลือกอย่างน้อย ${min} ข้อ` };
      if (ids.length > max) return { ok: false, questionId: q.id, error: `เลือกได้ไม่เกิน ${max} ข้อ` };
    }
    out.push({ questionId: q.id, text: null, optionIds: ids });
  }
  return { ok: true, answers: out };
}

/** "เลือกได้ 2–3 ข้อ" style hint for a multi-select question. */
export function multiSelectHint(q: { minSelect?: number | null; maxSelect?: number | null; options: unknown[] }) {
  const min = q.minSelect ?? 0;
  const max = q.maxSelect ?? q.options.length;
  if (min > 1 && min === max) return `เลือก ${min} ข้อ`;
  if (min > 1) return `เลือก ${min}–${max} ข้อ`;
  return max < q.options.length ? `เลือกได้ไม่เกิน ${max} ข้อ` : 'เลือกได้หลายข้อ';
}

/* ----------------------------------------------------------------- aggregation */

export interface QuestionResult {
  questionId: string;
  answered: number;
  /** Choice questions: votes per option, in option order. */
  options: { optionId: string; count: number }[];
  /** Text questions: the answers (name null when anonymous). */
  texts: { text: string; name: string | null }[];
}

export function aggregateResults(
  questions: { id: string; type: SurveyQuestionType; options: { id: string }[] }[],
  responses: { name: string | null; answers: { questionId: string; text: string | null; optionIds: string[] }[] }[],
): QuestionResult[] {
  return questions.map((q) => {
    const counts = new Map(q.options.map((o) => [o.id, 0]));
    const texts: QuestionResult['texts'] = [];
    let answered = 0;
    for (const r of responses) {
      const a = r.answers.find((x) => x.questionId === q.id);
      if (!a) continue;
      if (q.type === 'SHORT' || q.type === 'LONG') {
        if (a.text) {
          answered++;
          texts.push({ text: a.text, name: r.name });
        }
      } else if (a.optionIds.length) {
        answered++;
        for (const id of a.optionIds) if (counts.has(id)) counts.set(id, counts.get(id)! + 1);
      }
    }
    return {
      questionId: q.id,
      answered,
      options: q.options.map((o) => ({ optionId: o.id, count: counts.get(o.id) ?? 0 })),
      texts,
    };
  });
}

/* ------------------------------------------------------------------------ DTOs */

export interface SurveyOptionDto {
  id: string;
  label: string;
  imageUrl: string | null;
  imagePath: string | null;
}

export interface SurveyQuestionDto {
  id: string;
  type: SurveyQuestionType;
  title: string;
  description: string | null;
  imageUrl: string | null;
  imagePath: string | null;
  required: boolean;
  minSelect: number | null;
  maxSelect: number | null;
  options: SurveyOptionDto[];
}

/** Member's view of a survey card (event page banner, bot, my-events badges). */
export interface MySurveySummaryDto {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  status: SurveyStatus;
  closesAt: string | null;
  answered: boolean;
  questionCount: number;
}

export interface SurveyForMemberDto {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  description: string | null;
  status: SurveyStatus;
  closesAt: string | null;
  anonymous: boolean;
  /** Open, not past closesAt — the member may (re)submit. */
  canAnswer: boolean;
  questions: SurveyQuestionDto[];
  myAnswers: NormalizedAnswer[] | null;
  /** Present when the admin shares results and the member has answered. */
  results: QuestionResult[] | null;
  respondentCount: number | null;
}

export interface AdminSurveyListItemDto {
  id: string;
  title: string;
  status: SurveyStatus;
  audience: SurveyAudience;
  questionCount: number;
  recipientCount: number;
  responseCount: number;
  closesAt: string | null;
  createdAt: string;
}

export interface AdminSurveyDto {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  description: string | null;
  status: SurveyStatus;
  audience: SurveyAudience;
  selectedMemberIds: string[];
  anonymous: boolean;
  showResults: boolean;
  closesAt: string | null;
  sentAt: string | null;
  /** Structure can change only until the first answer arrives. */
  editable: boolean;
  responseCount: number;
  questions: SurveyQuestionDto[];
}

export interface AdminSurveyResultsDto {
  survey: AdminSurveyDto;
  recipients: { memberId: string; name: string; answered: boolean; answeredAt: string | null }[];
  results: QuestionResult[];
  /** Per-respondent rows for CSV export (empty when anonymous). */
  rows: { name: string; submittedAt: string; answers: NormalizedAnswer[] }[];
}
