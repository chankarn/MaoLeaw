'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import type {
  AdminSurveyDto,
  AdminSurveyListItemDto,
  AdminSurveyResultsDto,
  SurveyInput,
} from '@maoleaw/shared';

export function useEventSurveys(eventId: string) {
  return useQuery({
    queryKey: ['admin-event-surveys', eventId],
    queryFn: () => apiFetch<AdminSurveyListItemDto[]>(`/admin/events/${eventId}/surveys`),
    enabled: !!eventId,
  });
}

export function useAdminSurvey(id: string) {
  return useQuery({
    queryKey: ['admin-survey', id],
    queryFn: () => apiFetch<AdminSurveyDto>(`/admin/surveys/${id}`),
    enabled: !!id,
  });
}

export function useSurveyResults(id: string, enabled = true) {
  return useQuery({
    queryKey: ['admin-survey-results', id],
    queryFn: () => apiFetch<AdminSurveyResultsDto>(`/admin/surveys/${id}/results`),
    enabled: !!id && enabled,
    refetchInterval: 30_000,
  });
}

/** Members the admin can pick as recipients (registered, not banned, not guests). */
export function useMemberOptions() {
  return useQuery({
    queryKey: ['survey-member-options'],
    queryFn: () =>
      apiFetch<{ items: { id: string; customName: string; displayName: string; banned: boolean; isGuest: boolean }[] }>(
        '/admin/members?limit=100&banned=false',
      ),
    select: (d) => d.items.filter((m) => m.customName && !m.isGuest && !m.banned),
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: ['admin-event-surveys'] });
    if (id) {
      qc.invalidateQueries({ queryKey: ['admin-survey', id] });
      qc.invalidateQueries({ queryKey: ['admin-survey-results', id] });
    }
  };
}

export function useSaveSurvey(eventId: string, id?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: SurveyInput) =>
      id
        ? apiFetch<AdminSurveyDto>(`/admin/surveys/${id}`, { method: 'PUT', body: JSON.stringify(input) })
        : apiFetch<AdminSurveyDto>(`/admin/events/${eventId}/surveys`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: (s) => invalidate(s.id),
  });
}

/** send → recipients/pushed/failed · remind → sent/failed · delete → removed */
interface SurveyActionResult {
  recipients?: number;
  pushed?: number;
  failed?: number;
  sent?: number;
  removed?: boolean;
}

export function useSurveyAction(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ action, notify }: { action: 'send' | 'close' | 'reopen' | 'remind' | 'delete'; notify?: boolean }) =>
      apiFetch<SurveyActionResult>(action === 'delete' ? `/admin/surveys/${id}` : `/admin/surveys/${id}/${action}`, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        ...(action !== 'delete' && { body: JSON.stringify(action === 'send' ? { notify: !!notify } : {}) }),
      }),
    onSuccess: () => invalidate(id),
  });
}

export async function uploadSurveyImage(file: Blob) {
  const form = new FormData();
  form.append('image', file, 'image.jpg');
  return apiFetch<{ path: string; url: string | null }>('/admin/surveys/images', { method: 'POST', body: form });
}
