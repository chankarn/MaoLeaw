import { describe, expect, it } from 'vitest';
import {
  aggregateResults,
  checkAnswers,
  multiSelectHint,
  surveyInputSchema,
  type ValidatableQuestion,
} from './survey';

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const questions: ValidatableQuestion[] = [
  { id: u(1), type: 'SHORT', required: true, options: [] },
  { id: u(2), type: 'LONG', required: false, options: [] },
  { id: u(3), type: 'SINGLE', required: true, options: [{ id: u(31) }, { id: u(32) }] },
  { id: u(4), type: 'MULTI', required: false, minSelect: 2, maxSelect: 3, options: [{ id: u(41) }, { id: u(42) }, { id: u(43) }, { id: u(44) }] },
];

describe('checkAnswers', () => {
  it('accepts a full valid response and normalizes it', () => {
    const r = checkAnswers(questions, [
      { questionId: u(1), text: '  ลุงชัย ' },
      { questionId: u(2), text: '   ' },
      { questionId: u(3), optionIds: [u(31)] },
      { questionId: u(4), optionIds: [u(41), u(42), u(42)] },
    ]);
    expect(r).toEqual({
      ok: true,
      answers: [
        { questionId: u(1), text: 'ลุงชัย', optionIds: [] },
        { questionId: u(3), text: null, optionIds: [u(31)] },
        { questionId: u(4), text: null, optionIds: [u(41), u(42)] },
      ],
    });
  });

  it('requires required questions', () => {
    const r = checkAnswers(questions, [{ questionId: u(3), optionIds: [u(31)] }]);
    expect(r).toMatchObject({ ok: false, questionId: u(1) });
  });

  it('rejects options from another question and extra picks on single choice', () => {
    expect(checkAnswers(questions, [{ questionId: u(1), text: 'x' }, { questionId: u(3), optionIds: [u(41)] }])).toMatchObject({ ok: false, questionId: u(3) });
    expect(checkAnswers(questions, [{ questionId: u(1), text: 'x' }, { questionId: u(3), optionIds: [u(31), u(32)] }])).toMatchObject({ ok: false, error: 'เลือกได้ข้อเดียว' });
  });

  it('enforces multi-select bounds only when answered', () => {
    const base = [{ questionId: u(1), text: 'x' }, { questionId: u(3), optionIds: [u(31)] }];
    expect(checkAnswers(questions, [...base, { questionId: u(4), optionIds: [u(41)] }])).toMatchObject({ ok: false, error: 'เลือกอย่างน้อย 2 ข้อ' });
    expect(checkAnswers(questions, [...base, { questionId: u(4), optionIds: [u(41), u(42), u(43), u(44)] }])).toMatchObject({ ok: false, error: 'เลือกได้ไม่เกิน 3 ข้อ' });
    expect(checkAnswers(questions, base).ok).toBe(true);
  });

  it('rejects answers to unknown questions and over-long short answers', () => {
    expect(checkAnswers(questions, [{ questionId: u(9), text: 'x' }])).toMatchObject({ ok: false });
    expect(checkAnswers(questions, [{ questionId: u(1), text: 'x'.repeat(201) }, { questionId: u(3), optionIds: [u(31)] }])).toMatchObject({ ok: false, questionId: u(1) });
  });
});

describe('aggregateResults', () => {
  it('counts votes per option and collects text answers', () => {
    const res = aggregateResults(
      [
        { id: u(3), type: 'SINGLE', options: [{ id: u(31) }, { id: u(32) }] },
        { id: u(2), type: 'LONG', options: [] },
      ],
      [
        { name: 'ต้น', answers: [{ questionId: u(3), text: null, optionIds: [u(31)] }, { questionId: u(2), text: 'มีที่จอดรถ', optionIds: [] }] },
        { name: null, answers: [{ questionId: u(3), text: null, optionIds: [u(31)] }] },
        { name: 'บอส', answers: [{ questionId: u(3), text: null, optionIds: [u(32)] }] },
      ],
    );
    expect(res[0]).toEqual({ questionId: u(3), answered: 3, options: [{ optionId: u(31), count: 2 }, { optionId: u(32), count: 1 }], texts: [] });
    expect(res[1]).toMatchObject({ answered: 1, texts: [{ text: 'มีที่จอดรถ', name: 'ต้น' }] });
  });
});

describe('surveyInputSchema', () => {
  const q = { type: 'SINGLE', title: 'ร้านไหนดี', options: [{ label: 'ก' }, { label: 'ข' }] } as const;

  it('accepts a minimal survey', () => {
    expect(surveyInputSchema.safeParse({ title: 'รอบหน้า', audience: 'ATTENDEES', questions: [q] }).success).toBe(true);
  });

  it('needs 2+ options on choice questions and none on text questions', () => {
    expect(surveyInputSchema.safeParse({ title: 't', audience: 'ATTENDEES', questions: [{ ...q, options: [{ label: 'ก' }] }] }).success).toBe(false);
    expect(surveyInputSchema.safeParse({ title: 't', audience: 'ATTENDEES', questions: [{ type: 'SHORT', title: 'x', options: [{ label: 'ก' }] }] }).success).toBe(false);
  });

  it('needs selected members for a SELECTED audience', () => {
    expect(surveyInputSchema.safeParse({ title: 't', audience: 'SELECTED', questions: [q] }).success).toBe(false);
  });
});

describe('multiSelectHint', () => {
  it.each([
    [{ options: [1, 2, 3] }, 'เลือกได้หลายข้อ'],
    [{ maxSelect: 2, options: [1, 2, 3] }, 'เลือกได้ไม่เกิน 2 ข้อ'],
    [{ minSelect: 2, maxSelect: 2, options: [1, 2, 3] }, 'เลือก 2 ข้อ'],
    [{ minSelect: 2, maxSelect: 3, options: [1, 2, 3] }, 'เลือก 2–3 ข้อ'],
  ])('%j → %s', (q, hint) => {
    expect(multiSelectHint(q)).toBe(hint);
  });
});
