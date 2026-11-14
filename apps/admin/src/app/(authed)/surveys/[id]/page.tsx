'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download, Edit2, EyeOff, Lock, Megaphone, RotateCcw, Send, Trash2, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import type { AdminSurveyDto, AdminSurveyResultsDto, QuestionResult, SurveyQuestionDto } from '@maoleaw/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SURVEY_STATUS } from '@/components/survey-status';
import { fetchLineQuota } from '@/hooks/use-bills';
import { useAdminSurvey, useSurveyAction, useSurveyResults } from '@/hooks/use-surveys';
import { formatThaiDateTime } from '@/lib/utils';

const AUDIENCE_LABEL = { ATTENDEES: 'ทุกคนที่เข้าร่วมงาน', SELECTED: 'คนที่เลือกไว้', ALL_MEMBERS: 'สมาชิกทั้งหมด' } as const;
const TYPE_LABEL = { SINGLE: 'เลือก 1 ข้อ', MULTI: 'เลือกหลายข้อ', SHORT: 'ข้อความสั้น', LONG: 'ข้อความยาว' } as const;

export default function SurveyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: survey, isLoading } = useAdminSurvey(id);
  const results = useSurveyResults(id, !!survey && survey.status !== 'DRAFT');
  const action = useSurveyAction(id);
  const [sending, setSending] = useState(false);

  if (isLoading || !survey) {
    return <div className="m-8 h-60 animate-pulse rounded-lg bg-muted" />;
  }
  const pendingCount = results.data?.recipients.filter((r) => !r.answered).length ?? 0;
  const st = SURVEY_STATUS[survey.status];

  async function run(a: 'close' | 'reopen' | 'delete', confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    try {
      await action.mutateAsync({ action: a });
      if (a === 'delete') {
        toast.success('ลบแบบสอบถามแล้ว');
        router.push(`/events/${survey!.eventId}/surveys`);
      } else toast.success(a === 'close' ? 'ปิดรับแล้ว' : 'เปิดรับอีกครั้งแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สำเร็จ');
    }
  }

  async function remind() {
    let quotaLine = '';
    try {
      const q = await fetchLineQuota();
      quotaLine = q.limit === null ? '' : `\nโควต้าเหลือ ${Math.max(0, q.limit - q.used)} ข้อความ`;
    } catch {
      /* quota is a hint only */
    }
    if (!confirm(`ส่ง LINE ทวงคนที่ยังไม่ตอบ ${pendingCount} คน?\nใช้ push ${pendingCount} ข้อความ${quotaLine}`)) return;
    try {
      const r = await action.mutateAsync({ action: 'remind' });
      toast.success(`ทวงแล้ว ${r.sent ?? 0} คน${r.failed ? ` (ส่งไม่ถึง ${r.failed})` : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ทวงไม่สำเร็จ');
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      <header className="border-b border-amber-700 bg-gradient-to-r from-primary to-amber-500 px-4 py-4 text-white md:px-8 md:py-5">
        <Link href={`/events/${survey.eventId}/surveys`} className="-ml-1 mb-1 inline-flex items-center gap-1 px-1 py-1.5 text-xs text-white/80 hover:text-white">
          <ArrowLeft className="h-3 w-3" /> {survey.eventName}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold leading-tight">{survey.title}</h1>
            <p className="mt-0.5 text-sm text-white/80">
              {AUDIENCE_LABEL[survey.audience]}
              {survey.closesAt && ` · ปิดรับ ${formatThaiDateTime(survey.closesAt)}`}
              {survey.anonymous && ' · ไม่ระบุตัวตน'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Badge variant={st.variant} className="bg-white/90 text-xs text-stone-800">
              {st.label}
            </Badge>
            {survey.status !== 'CLOSED' && (
              <Button asChild variant="secondary" size="sm" className="bg-white text-primary hover:bg-amber-50">
                <Link href={`/surveys/${id}/edit`}>
                  <Edit2 className="mr-1.5 h-4 w-4" /> แก้ไข
                </Link>
              </Button>
            )}
            {survey.status === 'DRAFT' && (
              <Button size="sm" className="bg-stone-900 hover:bg-stone-800" onClick={() => setSending(true)}>
                <Send className="mr-1.5 h-4 w-4" /> ส่งแบบสอบถาม
              </Button>
            )}
            {survey.status === 'OPEN' && pendingCount > 0 && (
              <Button variant="secondary" size="sm" className="bg-white text-primary hover:bg-amber-50" onClick={remind} disabled={action.isPending}>
                <Megaphone className="mr-1.5 h-4 w-4" /> ทวง ({pendingCount})
              </Button>
            )}
            {survey.status === 'OPEN' && (
              <Button size="sm" className="bg-stone-900 hover:bg-stone-800" onClick={() => run('close', 'ปิดรับคำตอบ? สมาชิกจะตอบหรือแก้คำตอบไม่ได้อีก')}>
                <Lock className="mr-1.5 h-4 w-4" /> ปิดรับ
              </Button>
            )}
            {survey.status === 'CLOSED' && (
              <Button variant="secondary" size="sm" className="bg-white text-primary hover:bg-amber-50" onClick={() => run('reopen')}>
                <Unlock className="mr-1.5 h-4 w-4" /> เปิดรับใหม่
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/10 hover:text-white"
              aria-label="ลบแบบสอบถาม"
              onClick={() => run('delete', 'ลบแบบสอบถามนี้? คำตอบทั้งหมดจะหายไปด้วย')}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-8">
        {survey.status === 'DRAFT' ? (
          <DraftPreview survey={survey} />
        ) : results.data ? (
          <Results data={results.data} />
        ) : (
          <div className="h-60 animate-pulse rounded-lg bg-muted" />
        )}
      </div>

      <SendDialog survey={survey} open={sending} onClose={() => setSending(false)} />
    </div>
  );
}

function SendDialog({ survey, open, onClose }: { survey: AdminSurveyDto; open: boolean; onClose: () => void }) {
  const action = useSurveyAction(survey.id);
  const [notify, setNotify] = useState(true);
  const [quota, setQuota] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    fetchLineQuota()
      .then((q) => setQuota(q.limit === null ? 'ไม่จำกัด' : `เหลือ ${Math.max(0, q.limit - q.used)} จาก ${q.limit} ข้อความ`))
      .catch(() => setQuota('เช็คไม่ได้'));
  }, [open]);

  async function send() {
    try {
      const r = await action.mutateAsync({ action: 'send', notify });
      toast.success(
        `ส่งถึง ${r.recipients} คนแล้ว${notify ? ` · แจ้ง LINE ${r.pushed}${r.failed ? ` (ไม่ถึง ${r.failed})` : ''}` : ''}`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ส่งไม่สำเร็จ');
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ส่งแบบสอบถาม</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>
            ส่งถึง <span className="font-semibold">{AUDIENCE_LABEL[survey.audience]}</span>
            {survey.audience === 'SELECTED' && ` (${survey.selectedMemberIds.length} คน)`} สมาชิกจะเห็นแบนเนอร์ในหน้างาน และถามบอทได้
          </p>
          <label className="flex items-start gap-2 rounded-lg border p-3">
            <Checkbox checked={notify} onChange={() => setNotify((v) => !v)} />
            <span>
              แจ้งทาง LINE ด้วย
              <span className="block text-xs text-muted-foreground">ใช้ push คนละ 1 ข้อความ · โควต้าเดือนนี้ {quota || '…'}</span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">หลังส่งแล้วจะเปลี่ยนคนที่ถามไม่ได้ และเมื่อมีคนตอบ จะแก้คำถามไม่ได้</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={send} disabled={action.isPending}>
            {action.isPending ? 'กำลังส่ง…' : 'ส่งเลย'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DraftPreview({ survey }: { survey: AdminSurveyDto }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">ยังเป็น Draft สมาชิกยังไม่เห็น กด &quot;ส่งแบบสอบถาม&quot; เมื่อพร้อม</p>
      {survey.description && <p className="whitespace-pre-line text-sm">{survey.description}</p>}
      {survey.questions.map((q, i) => (
        <Card key={q.id} className="space-y-2 p-4">
          <QuestionHeader q={q} index={i} />
          {q.options.length > 0 && (
            <ul className="space-y-1 text-sm">
              {q.options.map((o) => (
                <li key={o.id} className="flex items-center gap-2">
                  <Thumb url={o.imageUrl} />
                  {o.label}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </>
  );
}

function QuestionHeader({ q, index }: { q: SurveyQuestionDto; index: number }) {
  return (
    <div>
      <p className="font-semibold">
        <span className="mr-1 text-muted-foreground">{index + 1}.</span>
        {q.title}
        {q.required && <span className="ml-0.5 text-red-500">*</span>}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{TYPE_LABEL[q.type]}</span>
      </p>
      {q.description && <p className="text-sm text-muted-foreground">{q.description}</p>}
      {q.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.imageUrl} alt="" className="mt-2 max-h-48 rounded-lg object-contain" />
      )}
    </div>
  );
}

function Thumb({ url }: { url: string | null }) {
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />;
}

function Results({ data }: { data: AdminSurveyResultsDto }) {
  const answered = data.recipients.filter((r) => r.answered).length;
  const pending = data.recipients.filter((r) => !r.answered);

  function exportCsv() {
    const qs = data.survey.questions;
    const label = (q: SurveyQuestionDto, a: { text: string | null; optionIds: string[] } | undefined) =>
      !a ? '' : a.text ?? a.optionIds.map((id) => q.options.find((o) => o.id === id)?.label ?? '').join(' | ');
    const rows = [['ชื่อ', 'ตอบเมื่อ', ...qs.map((q) => q.title)]];
    for (const r of data.rows) {
      rows.push([r.name, r.submittedAt, ...qs.map((q) => label(q, r.answers.find((a) => a.questionId === q.id)))]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `survey-${data.survey.title}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">ตอบแล้ว</p>
          <p className="text-2xl font-bold">
            {answered} <span className="text-base font-normal text-muted-foreground">/ {data.recipients.length}</span>
          </p>
        </Card>
        <Card className="p-4 sm:col-span-2">
          <p className="text-xs text-muted-foreground">ยังไม่ตอบ ({pending.length})</p>
          <p className="mt-1 text-sm">{pending.length ? pending.map((p) => p.name).join(', ') : 'ตอบครบทุกคนแล้ว 🎉'}</p>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {data.survey.anonymous ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <EyeOff className="h-3.5 w-3.5" /> ไม่ระบุตัวตน แสดงเฉพาะผลรวม
          </p>
        ) : (
          <span />
        )}
        {!data.survey.anonymous && data.rows.length > 0 && (
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" /> CSV
          </Button>
        )}
      </div>

      {data.survey.questions.map((q, i) => (
        <QuestionResultCard key={q.id} q={q} index={i} result={data.results.find((r) => r.questionId === q.id)} />
      ))}

      {data.survey.status === 'CLOSED' && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <RotateCcw className="h-3.5 w-3.5" /> กด &quot;เปิดรับใหม่&quot; ถ้าอยากให้ตอบเพิ่ม
        </p>
      )}
    </>
  );
}

function QuestionResultCard({ q, index, result }: { q: SurveyQuestionDto; index: number; result?: QuestionResult }) {
  const total = Math.max(1, result?.answered ?? 0);
  const choice = q.type === 'SINGLE' || q.type === 'MULTI';
  const top = choice ? Math.max(0, ...(result?.options.map((o) => o.count) ?? [0])) : 0;

  return (
    <Card className="space-y-3 p-4">
      <QuestionHeader q={q} index={index} />
      <p className="text-xs text-muted-foreground">ตอบ {result?.answered ?? 0} คน</p>
      {choice ? (
        <ul className="space-y-2.5">
          {q.options.map((o) => {
            const count = result?.options.find((x) => x.optionId === o.id)?.count ?? 0;
            const pct = Math.round((count / total) * 100);
            return (
              <li key={o.id} className="flex items-center gap-3">
                <Thumb url={o.imageUrl} />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className={count === top && count > 0 ? 'font-semibold' : ''}>{o.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {count} · {pct}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : result?.texts.length ? (
        <ul className="space-y-1.5">
          {result.texts.map((t, i) => (
            <li key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <span className="whitespace-pre-line">{t.text}</span>
              {t.name && <span className="ml-2 text-xs text-muted-foreground">· {t.name}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">ยังไม่มีคำตอบ</p>
      )}
    </Card>
  );
}
