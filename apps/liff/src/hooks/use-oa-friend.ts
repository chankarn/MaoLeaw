'use client';
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { getOaFriendship } from '@/lib/liff';

export const LINE_OA_ID = process.env.NEXT_PUBLIC_LINE_OA_ID?.trim() || null;

/** LINE's "add friend" link for the OA (opens the add screen inside the LINE app). */
export function addOaUrl() {
  return LINE_OA_ID ? `https://line.me/R/ti/p/${encodeURIComponent(LINE_OA_ID)}` : null;
}

/**
 * Has this member added the LINE OA? Re-checked when the app regains focus (e.g. after
 * coming back from the add-friend screen) and reported to the API so admins can see
 * who won't receive bill/reminder pushes.
 */
export function useOaFriend() {
  const query = useQuery({
    queryKey: ['oa-friend'],
    queryFn: getOaFriendship,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  const reported = useRef<boolean | null>(null);
  useEffect(() => {
    const v = query.data;
    if (typeof v !== 'boolean' || reported.current === v) return;
    reported.current = v;
    apiFetch('/members/me/oa-friend', { method: 'PUT', body: JSON.stringify({ isFriend: v }) }).catch(() => {
      reported.current = null;
    });
  }, [query.data]);
  return query.data ?? null;
}
