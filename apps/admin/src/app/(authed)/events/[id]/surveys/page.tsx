'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ClipboardList, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminEvent } from '@/hooks/use-events';
import { useEventSurveys } from '@/hooks/use-surveys';
import { formatThaiDateTime } from '@/lib/utils';
import { SURVEY_STATUS } from '@/components/survey-status';

export default function EventSurveysPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const event = useAdminEvent(id);
  const surveys = useEventSurveys(id);

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-amber-700 bg-gradient-to-r from-primary to-amber-500 px-4 py-4 text-white md:px-8 md:py-5">
        <button onClick={() => router.push('/events')} className="-ml-1 mb-1 inline-flex items-center gap-1 px-1 py-1.5 text-xs text-white/80 hover:text-white">
          <ArrowLeft className="h-3 w-3" /> Events
        </button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">แบบสอบถาม</h1>
            <p className="truncate text-sm text-white/80">{event.data?.name ?? '…'}</p>
          </div>
          <Button asChild variant="secondary" className="bg-white text-primary shadow hover:bg-amber-50">
            <Link href={`/events/${id}/surveys/new`}>
              <Plus className="mr-1.5 h-4 w-4" /> สร้างแบบสอบถาม
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-3 p-4 md:p-8">
        {surveys.isLoading ? (
          [1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />)
        ) : !surveys.data?.length ? (
          <Card className="flex flex-col items-center gap-2 p-10 text-center">
            <ClipboardList className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium">ยังไม่มีแบบสอบถามในงานนี้</p>
            <p className="text-sm text-muted-foreground">ถามร้าน ถามวัน หรือถามความเห็นหลังงานก็ได้</p>
          </Card>
        ) : (
          surveys.data.map((s) => (
            <Link key={s.id} href={`/surveys/${s.id}`}>
              <Card className="mb-3 flex items-center gap-3 p-4 transition hover:border-primary/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.questionCount} คำถาม
                    {s.status !== 'DRAFT' && ` · ตอบแล้ว ${s.responseCount}/${s.recipientCount}`}
                    {s.closesAt && ` · ปิดรับ ${formatThaiDateTime(s.closesAt)}`}
                  </p>
                </div>
                <Badge variant={SURVEY_STATUS[s.status].variant}>{SURVEY_STATUS[s.status].label}</Badge>
              </Card>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
