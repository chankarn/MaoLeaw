'use client';
import { useParams } from 'next/navigation';
import { SurveyBuilder } from '@/components/survey-builder';
import { useAdminSurvey } from '@/hooks/use-surveys';

export default function EditSurveyPage() {
  const { id } = useParams<{ id: string }>();
  const { data } = useAdminSurvey(id);
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-amber-700 bg-gradient-to-r from-primary to-amber-500 px-4 py-4 text-white md:px-8 md:py-5">
        <h1 className="text-xl font-semibold">แก้แบบสอบถาม</h1>
        <p className="truncate text-sm text-white/80">{data?.eventName ?? '…'}</p>
      </header>
      <div className="mx-auto max-w-3xl p-4 md:p-8">
        {data ? <SurveyBuilder eventId={data.eventId} initial={data} /> : <div className="h-60 animate-pulse rounded-lg bg-muted" />}
      </div>
    </div>
  );
}
