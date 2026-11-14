'use client';
import Link from 'next/link';
import { CheckCircle2, ChevronRight, ClipboardList, Lock } from 'lucide-react';
import type { MySurveySummaryDto } from '@maoleaw/shared';
import { useEventSurveys, usePendingSurveys } from '@/hooks/use-surveys';
import { cn, formatThaiDateTime } from '@/lib/utils';

function href(s: MySurveySummaryDto) {
  return `/events/${s.eventId}/surveys/${s.id}`;
}

/** Event page: one row per survey sent to me — waiting, answered, or closed. */
export function EventSurveyBanners({ eventId }: { eventId: string }) {
  const { data } = useEventSurveys(eventId);
  if (!data?.length) return null;
  const pending = data.filter((s) => !s.answered && s.status === 'OPEN');
  const rest = data.filter((s) => !(s.answered === false && s.status === 'OPEN'));

  return (
    <section className="relative mt-4 space-y-2 px-4">
      {pending.length > 0 && (
        <Link
          href={href(pending[0]!)}
          className="block rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-900 transition active:scale-[0.98]"
        >
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <ClipboardList className="h-4 w-4" />
            มี {pending.length} แบบสอบถามรอคุณตอบ
          </p>
          {pending.map((s) => (
            <p key={s.id} className="mt-1 flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{s.title}</span>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </p>
          ))}
        </Link>
      )}
      {rest.map((s) => (
        <Link
          key={s.id}
          href={href(s)}
          className="flex items-center gap-2 rounded-2xl border bg-white px-3 py-2.5 text-sm transition active:scale-[0.98]"
        >
          {s.status === 'CLOSED' ? (
            <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span className="min-w-0 flex-1 truncate">{s.title}</span>
          <span className={cn('shrink-0 text-xs', s.status === 'CLOSED' ? 'text-muted-foreground' : 'text-emerald-700')}>
            {s.status === 'CLOSED' ? (s.answered ? 'ปิดรับแล้ว · ดูคำตอบ' : 'ปิดรับแล้ว') : 'ตอบแล้ว · แก้ได้'}
          </span>
        </Link>
      ))}
    </section>
  );
}

/** Home: surveys waiting for an answer across all events. */
export function PendingSurveysCard() {
  const { data } = usePendingSurveys();
  if (!data?.length) return null;
  return (
    <section className="mt-4 px-4">
      <div className="overflow-hidden rounded-2xl border border-amber-300 bg-white shadow-sm">
        <p className="flex items-center gap-1.5 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
          <ClipboardList className="h-4 w-4" />
          แบบสอบถามรอคุณตอบ {data.length} ชุด
        </p>
        <ul className="divide-y">
          {data.map((s) => (
            <li key={s.id}>
              <Link href={href(s)} className="flex items-center gap-3 px-4 py-3 active:bg-amber-50">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {s.eventName}
                    {s.closesAt && ` · ปิดรับ ${formatThaiDateTime(s.closesAt)}`}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** eventId → number of surveys still to answer (badges on event lists). */
export function usePendingCountByEvent() {
  const { data } = usePendingSurveys();
  const map = new Map<string, number>();
  for (const s of data ?? []) map.set(s.eventId, (map.get(s.eventId) ?? 0) + 1);
  return map;
}
