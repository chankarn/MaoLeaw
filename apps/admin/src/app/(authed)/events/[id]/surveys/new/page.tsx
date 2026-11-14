'use client';
import { useParams } from 'next/navigation';
import { SurveyBuilder } from '@/components/survey-builder';
import { useAdminEvent } from '@/hooks/use-events';

export default function NewSurveyPage() {
  const { id } = useParams<{ id: string }>();
  const event = useAdminEvent(id);
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-amber-700 bg-gradient-to-r from-primary to-amber-500 px-4 py-4 text-white md:px-8 md:py-5">
        <h1 className="text-xl font-semibold">สร้างแบบสอบถาม</h1>
        <p className="truncate text-sm text-white/80">{event.data?.name ?? '…'}</p>
      </header>
      <div className="mx-auto max-w-3xl p-4 md:p-8">
        <SurveyBuilder eventId={id} />
      </div>
    </div>
  );
}
