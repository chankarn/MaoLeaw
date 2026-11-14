import type { SurveyStatus } from '@maoleaw/shared';

export const SURVEY_STATUS: Record<SurveyStatus, { label: string; variant: 'secondary' | 'success' | 'outline' }> = {
  DRAFT: { label: 'Draft', variant: 'secondary' },
  OPEN: { label: 'เปิดรับ', variant: 'success' },
  CLOSED: { label: 'ปิดแล้ว', variant: 'outline' },
};
