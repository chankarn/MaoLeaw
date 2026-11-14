'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, CheckCircle2, EyeOff, Lock } from 'lucide-react';
import { toast } from 'sonner';
import {
  checkAnswers,
  multiSelectHint,
  SURVEY_LIMITS,
  type QuestionResult,
  type SurveyForMemberDto,
  type SurveyQuestionDto,
} from '@maoleaw/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorState } from '@/components/error-state';
import { useSubmitSurvey, useSurvey } from '@/hooks/use-surveys';
import { ApiError } from '@/lib/api';
import { cn, formatThaiDateTime } from '@/lib/utils';

type Draft = Record<string, { text: string; optionIds: string[] }>;

function draftFrom(s: SurveyForMemberDto): Draft {
  const d: Draft = {};
  for (const q of s.questions) d[q.id] = { text: '', optionIds: [] };
  for (const a of s.myAnswers ?? []) d[a.questionId] = { text: a.text ?? '', optionIds: a.optionIds };
  return d;
}

function isAnswered(q: SurveyQuestionDto, a: Draft[string] | undefined) {
  if (!a) return false;
  return q.type === 'SHORT' || q.type === 'LONG' ? a.text.trim().length > 0 : a.optionIds.length > 0;
}

export default function SurveyPage() {
  const { id: eventId, surveyId } = useParams<{ id: string; surveyId: string }>();
  const { data, isLoading, isError, error, refetch } = useSurvey(surveyId);
  const submit = useSubmitSurvey(surveyId, eventId);
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (data) {
      setDraft(draftFrom(data));
      setEditing(!data.myAnswers);
    }
  }, [data]);

  const progress = useMemo(() => {
    if (!data) return 0;
    const done = data.questions.filter((q) => isAnswered(q, draft[q.id])).length;
    return Math.round((done / Math.max(1, data.questions.length)) * 100);
  }, [data, draft]);

  if (isLoading) {
    return (
      <main className="mx-auto max-w-[480px] space-y-3 px-4 pt-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
        ))}
      </main>
    );
  }
  if (isError || !data) {
    const status = error instanceof ApiError ? error.problem.status : 0;
    if (status === 403 || status === 404) {
      return (
        <main className="mx-auto flex min-h-[70vh] max-w-[480px] flex-col items-center justify-center gap-3 px-6 text-center">
          <Lock className="h-10 w-10 text-muted-foreground" />
          <p className="font-semibold">{status === 403 ? 'แบบสอบถามนี้ไม่ได้ส่งถึงคุณ' : 'ไม่พบแบบสอบถามนี้'}</p>
          <Link href={`/events/${eventId}`} className="text-sm text-primary underline">
            กลับไปหน้างาน
          </Link>
        </main>
      );
    }
    return <ErrorState onRetry={refetch} />;
  }

  const readOnly = !data.canAnswer || !editing;

  function setText(qid: string, text: string) {
    setDraft((d) => ({ ...d, [qid]: { text, optionIds: [] } }));
    setErrors((e) => ({ ...e, [qid]: '' }));
  }

  function toggle(q: SurveyQuestionDto, optionId: string) {
    setErrors((e) => ({ ...e, [q.id]: '' }));
    setDraft((d) => {
      const cur = d[q.id]?.optionIds ?? [];
      if (q.type === 'SINGLE') return { ...d, [q.id]: { text: '', optionIds: cur[0] === optionId ? [] : [optionId] } };
      if (cur.includes(optionId)) return { ...d, [q.id]: { text: '', optionIds: cur.filter((x) => x !== optionId) } };
      const max = q.maxSelect ?? q.options.length;
      if (cur.length >= max) {
        toast.error(`เลือกได้ไม่เกิน ${max} ข้อ`);
        return d;
      }
      return { ...d, [q.id]: { text: '', optionIds: [...cur, optionId] } };
    });
  }

  async function handleSubmit() {
    if (!data) return;
    const answers = data.questions.map((q) => ({ questionId: q.id, text: draft[q.id]?.text ?? '', optionIds: draft[q.id]?.optionIds ?? [] }));
    const check = checkAnswers(data.questions, answers);
    if (!check.ok) {
      if (check.questionId) {
        setErrors({ [check.questionId]: check.error });
        document.getElementById(`q-${check.questionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      toast.error(check.error);
      return;
    }
    try {
      await submit.mutateAsync({ answers: check.answers });
      setEditing(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast.success(data.myAnswers ? 'บันทึกการแก้ไขแล้ว' : 'ส่งคำตอบแล้ว ขอบคุณ 🙏');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ส่งคำตอบไม่สำเร็จ');
    }
  }

  return (
    <main className="mx-auto max-w-[480px] pb-32">
      <header className="sticky top-0 z-20 border-b bg-white/95 px-4 pb-3 pt-4 backdrop-blur">
        <Link href={`/events/${eventId}`} className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-xs text-muted-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          {data.eventName}
        </Link>
        <h1 className="mt-1 text-xl font-bold leading-snug">{data.title}</h1>
        {editing && data.canAnswer && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </header>

      <div className="space-y-3 px-4 pt-4">
        {data.description && <p className="whitespace-pre-line text-sm text-muted-foreground">{data.description}</p>}
        <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
          {data.closesAt && <span>ปิดรับ {formatThaiDateTime(data.closesAt)}</span>}
          {data.anonymous && (
            <span className="inline-flex items-center gap-1">
              <EyeOff className="h-3 w-3" /> ไม่ระบุตัวตน admin จะไม่เห็นว่าใครตอบอะไร
            </span>
          )}
        </div>

        {data.myAnswers && !editing && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
            <p className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-5 w-5" /> ส่งคำตอบแล้ว ขอบคุณ
            </p>
            <p className="mt-1 text-xs">
              {data.canAnswer ? 'แก้คำตอบได้จนกว่าจะปิดรับ' : 'แบบสอบถามนี้ปิดรับแล้ว'}
            </p>
            {data.canAnswer && (
              <Button variant="outline" size="sm" className="mt-3 bg-white" onClick={() => setEditing(true)}>
                แก้คำตอบ
              </Button>
            )}
          </div>
        )}
        {!data.myAnswers && !data.canAnswer && (
          <div className="rounded-2xl border bg-muted/50 p-4 text-sm text-muted-foreground">
            <Lock className="mr-1 inline h-4 w-4" /> แบบสอบถามนี้ปิดรับคำตอบแล้ว
          </div>
        )}

        {data.questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            index={i + 1}
            q={q}
            value={draft[q.id]}
            error={errors[q.id]}
            readOnly={readOnly}
            result={!editing ? data.results?.find((r) => r.questionId === q.id) : undefined}
            respondents={data.respondentCount}
            onText={(t) => setText(q.id, t)}
            onToggle={(o) => toggle(q, o)}
          />
        ))}
      </div>

      {editing && data.canAnswer && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white px-4 py-3">
          <div className="mx-auto flex max-w-[480px] gap-2">
            {data.myAnswers && (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setDraft(draftFrom(data));
                  setErrors({});
                  setEditing(false);
                }}
              >
                ยกเลิก
              </Button>
            )}
            <Button className="flex-[2]" size="lg" onClick={handleSubmit} disabled={submit.isPending}>
              {submit.isPending ? 'กำลังส่ง…' : data.myAnswers ? 'บันทึกการแก้ไข' : 'ส่งคำตอบ'}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

function QuestionCard({
  index,
  q,
  value,
  error,
  readOnly,
  result,
  respondents,
  onText,
  onToggle,
}: {
  index: number;
  q: SurveyQuestionDto;
  value: Draft[string] | undefined;
  error?: string;
  readOnly: boolean;
  result?: QuestionResult;
  respondents: number | null;
  onText: (t: string) => void;
  onToggle: (optionId: string) => void;
}) {
  const choice = q.type === 'SINGLE' || q.type === 'MULTI';
  const withImages = choice && q.options.some((o) => o.imageUrl);
  const picked = value?.optionIds ?? [];
  const max = q.type === 'SHORT' ? SURVEY_LIMITS.shortAnswer : SURVEY_LIMITS.longAnswer;
  const total = result ? Math.max(1, result.answered) : 1;

  return (
    <section
      id={`q-${q.id}`}
      className={cn('rounded-2xl border bg-white p-4 shadow-sm', error && 'border-red-400 ring-1 ring-red-200')}
    >
      <p className="font-semibold leading-snug">
        <span className="mr-1 text-muted-foreground">{index}.</span>
        {q.title}
        {q.required && <span className="ml-0.5 text-red-500">*</span>}
      </p>
      {q.description && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{q.description}</p>}
      {q.type === 'MULTI' && <p className="mt-1 text-xs text-primary">{multiSelectHint(q)}</p>}
      {q.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.imageUrl} alt="" className="mt-3 max-h-64 w-full rounded-xl bg-muted object-contain" />
      )}

      <div className="mt-3">
        {q.type === 'SHORT' && (
          <Input value={value?.text ?? ''} onChange={(e) => onText(e.target.value)} maxLength={max} disabled={readOnly} placeholder="คำตอบของคุณ" />
        )}
        {q.type === 'LONG' && (
          <>
            <textarea
              value={value?.text ?? ''}
              onChange={(e) => onText(e.target.value)}
              maxLength={max}
              disabled={readOnly}
              rows={4}
              placeholder="พิมพ์ได้เลย"
              className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
            />
            {!readOnly && <p className="text-right text-[11px] text-muted-foreground">{(value?.text ?? '').length}/{max}</p>}
          </>
        )}
        {choice && (
          <div className={cn(withImages ? 'grid grid-cols-2 gap-2' : 'space-y-2')}>
            {q.options.map((o) => {
              const on = picked.includes(o.id);
              const count = result?.options.find((x) => x.optionId === o.id)?.count;
              return (
                <button
                  key={o.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onToggle(o.id)}
                  className={cn(
                    'relative w-full overflow-hidden rounded-xl border text-left text-sm transition',
                    withImages ? 'p-1.5' : 'flex items-center gap-2.5 px-3 py-3',
                    on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-input bg-white',
                    !readOnly && 'active:scale-[0.98]',
                  )}
                >
                  {withImages && (
                    <div className="mb-1.5 aspect-square w-full overflow-hidden rounded-lg bg-muted">
                      {o.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.imageUrl} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                  )}
                  <span className={cn('flex items-center gap-2', withImages && 'px-1 pb-0.5')}>
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center border',
                        q.type === 'SINGLE' ? 'rounded-full' : 'rounded',
                        on ? 'border-primary bg-primary text-white' : 'border-stone-300 bg-white',
                      )}
                    >
                      {on && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{o.label}</span>
                  </span>
                  {count !== undefined && (
                    <span className={cn('mt-1 block', withImages ? 'px-1' : 'ml-auto shrink-0 text-xs')}>
                      <span className="text-xs font-medium tabular-nums text-primary">
                        {count} · {Math.round((count / total) * 100)}%
                      </span>
                      {withImages && (
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full bg-primary" style={{ width: `${(count / total) * 100}%` }} />
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {result && !choice && result.texts.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">คำตอบจากทุกคน ({result.texts.length})</p>
          {result.texts.slice(0, 30).map((t, i) => (
            <p key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
              {t.text}
            </p>
          ))}
        </div>
      )}
      {result && choice && respondents !== null && (
        <p className="mt-2 text-right text-[11px] text-muted-foreground">ตอบแล้ว {respondents} คน</p>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}
