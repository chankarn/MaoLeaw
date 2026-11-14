'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiFetch } from '@/lib/api';
import type { MySurveySummaryDto, SurveyForMemberDto, SurveyResponseInput } from '@maoleaw/shared';

/** Surveys sent to me in one event (banners on the event page). */
export function useEventSurveys(eventId: string) {
  return useQuery({
    queryKey: ['event-surveys', eventId],
    queryFn: () => apiFetch<MySurveySummaryDto[]>(`/events/${eventId}/surveys`),
    enabled: !!eventId,
  });
}

/** Open surveys I still have to answer, across events (home card, my-events badges). */
export function usePendingSurveys() {
  return useQuery({
    queryKey: ['pending-surveys'],
    queryFn: () => apiFetch<MySurveySummaryDto[]>('/members/me/surveys'),
  });
}

export function useSurvey(id: string) {
  return useQuery({
    queryKey: ['survey', id],
    queryFn: () => apiFetch<SurveyForMemberDto>(`/surveys/${id}`),
    enabled: !!id,
    retry: (count, err) => !(err instanceof ApiError && [403, 404].includes(err.problem.status)) && count < 2,
  });
}

export function useSubmitSurvey(id: string, eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SurveyResponseInput) =>
      apiFetch<SurveyForMemberDto>(`/surveys/${id}/response`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: (data) => {
      qc.setQueryData(['survey', id], data);
      qc.invalidateQueries({ queryKey: ['event-surveys', eventId] });
      qc.invalidateQueries({ queryKey: ['pending-surveys'] });
    },
  });
}
