'use client';
import { BellRing } from 'lucide-react';
import { addOaUrl, useOaFriend } from '@/hooks/use-oa-friend';
import { cn } from '@/lib/utils';

/**
 * Shown when the member hasn't added the LINE OA: without it, bill notices, payment
 * reminders and survey invites can't reach them.
 */
export function AddOaBanner({ reason = 'รับแจ้งเตือนบิลและการทวงเงิน', className }: { reason?: string; className?: string }) {
  const isFriend = useOaFriend();
  const url = addOaUrl();
  if (isFriend !== false || !url) return null;
  return (
    <a
      href={url}
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-[#06C755]/40 bg-[#06C755]/10 p-3 text-sm transition active:scale-[0.98]',
        className,
      )}
    >
      <BellRing className="h-5 w-5 shrink-0 text-[#06C755]" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-stone-800">แอดเพื่อน MaoLeaw ก่อนนะ</span>
        <span className="block text-xs text-stone-600">เพื่อ{reason} ไม่งั้นจะไม่ได้รับข้อความจากแอป</span>
      </span>
      <span className="shrink-0 rounded-full bg-[#06C755] px-3 py-1.5 text-xs font-bold text-white">แอดเพื่อน</span>
    </a>
  );
}
