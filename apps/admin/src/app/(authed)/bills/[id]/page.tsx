// File: apps/admin/src/app/(authed)/bills/[id]/page.tsx
'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  DollarSign,
  Edit2,
  Lock,
  Megaphone,
  RefreshCcw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  useAdminBill,
  useBulkMarkShares,
  useCloseBill,
  useDeleteBill,
  useMarkShare,
  useRemindUnpaid,
  useResetToDraft,
  useRejectClaim,
  useRetryPush,
  useSendBill,
  useSlipImageUrl,
  fetchLineQuota,
} from '@/hooks/use-bills';
import { cn, formatBaht, formatThaiDateTime } from '@/lib/utils';

const STATUS_VARIANT = { DRAFT: 'outline', SENT: 'warning', CLOSED: 'success' } as const;
const AUTO_CLOSED_MSG = 'ทุกคนจ่ายครบแล้ว ปิดบิลให้อัตโนมัติ 🎉';
const STATUS_TH = { PENDING: 'รอชำระ', CLAIMED: 'แจ้งโอนแล้ว', PAID: 'ชำระแล้ว' } as const;
const ITEM_TYPE_LABEL = {
  LIQUOR: '🥃 เหล้า',
  BEER: '🍺 เบียร์',
  MIXER: '🧊 มิกเซอร์',
  SHARED: '👥 หารทุกคน',
  CUSTOM: '✏️ เลือกเอง',
} as const;

export default function BillDetailPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: bill, isLoading } = useAdminBill(id);
  const send = useSendBill(id);
  const close = useCloseBill(id);
  const remind = useRemindUnpaid(id);
  const mark = useMarkShare(id);
  const bulkMark = useBulkMarkShares(id);
  const retry = useRetryPush(id);
  const [rejecting, setRejecting] = useState<{ id: string; name: string; amount: number } | null>(null);
  const del = useDeleteBill();
  const reset = useResetToDraft(id);

  const [autoSendDone, setAutoSendDone] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (search.get('action') === 'send' && bill?.status === 'DRAFT' && !autoSendDone) {
      setAutoSendDone(true);
      send
        .mutateAsync()
        .then((r) => {
          toast.success(`ส่งแล้ว ${r.sent}/${r.sent + r.failed} คน`);
          router.replace(`/bills/${id}`);
        })
        .catch((err) => toast.error(err instanceof Error ? err.message : 'ส่งไม่สำเร็จ'));
    }
  }, [search, bill, autoSendDone, send, router, id]);

  const stats = useMemo(() => {
    if (!bill) return null;
    const paid = bill.shares.filter((s) => s.paymentStatus === 'PAID');
    const claimed = bill.shares.filter((s) => s.paymentStatus === 'CLAIMED');
    const pending = bill.shares.filter((s) => s.paymentStatus === 'PENDING');
    return {
      paidCount: paid.length,
      paidAmount: paid.reduce((s, x) => s + x.amount, 0),
      claimedCount: claimed.length,
      claimedAmount: claimed.reduce((s, x) => s + x.amount, 0),
      pendingCount: pending.length,
      pendingAmount: pending.reduce((s, x) => s + x.amount, 0),
      // Guests have no LINE — reminders can't reach them.
      remindableCount: pending.filter((x) => !x.member.isGuest).length,
      totalShares: bill.shares.length,
    };
  }, [bill]);

  if (isLoading || !bill || !stats) {
    return <div className="p-8 text-muted-foreground">Loading…</div>;
  }

  const selectedShares = bill.shares.filter((s) => selected.has(s.id));
  const allSelected = bill.shares.length > 0 && selected.size === bill.shares.length;
  const someSelected = selected.size > 0 && selected.size < bill.shares.length;

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(bill!.shares.map((s) => s.id)));
  }
  function toggleOne(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }
  function clearSelection() {
    setSelected(new Set());
  }

  async function handleSend() {
    try {
      const r = await send.mutateAsync();
      toast.success(`ส่งแล้ว ${r.sent} คน${r.failed > 0 ? ` (ส่งไม่ถึง ${r.failed} คน)` : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ส่งไม่สำเร็จ');
    }
  }

  async function handleRemind() {
    const count = stats?.remindableCount ?? 0;
    let quotaLine = '';
    try {
      const q = await fetchLineQuota();
      quotaLine =
        q.limit === null
          ? `\nโควต้า push เดือนนี้: ใช้ไป ${q.used} (ไม่จำกัด)`
          : `\nโควต้า push เดือนนี้: ใช้ไป ${q.used}/${q.limit} เหลือ ${Math.max(0, q.limit - q.used)}`;
    } catch {
      quotaLine = '\n(เช็คโควต้า LINE ไม่ได้)';
    }
    if (!confirm(`ส่งข้อความทวงเงินถึง ${count} คนที่ยังไม่จ่าย?\nใช้โควต้า push ${count} ข้อความ${quotaLine}`)) {
      return;
    }
    try {
      const r = await remind.mutateAsync();
      toast.success(`ทวงแล้ว ${r.sent} คน${r.failed > 0 ? ` (ส่งไม่ถึง ${r.failed} คน)` : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ทวงเงินไม่สำเร็จ');
    }
  }

  async function handleClose() {
    if (!confirm('ปิดบิลแล้ว สมาชิกจะแจ้งโอนไม่ได้อีก และรูปสลิปที่รอตรวจจะถูกลบ ยืนยัน?')) return;
    try {
      await close.mutateAsync();
      toast.success('ปิดบิลแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ปิดบิลไม่สำเร็จ');
    }
  }

  async function handleDelete() {
    if (!confirm(`ลบบิล "${bill?.name}" ?`)) return;
    try {
      await del.mutateAsync(id);
      toast.success('ลบเรียบร้อย');
      router.push('/bills');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ลบไม่สำเร็จ');
    }
  }

  async function handleReset() {
    if (
      !confirm(
        'รีเซ็ตเป็น Draft จะ:\n• ล้างสถานะแจ้งโอน/ชำระ และสลิปของทุกคน\n• ต้อง Send ใหม่หลังแก้\n\nยืนยัน?',
      )
    )
      return;
    try {
      await reset.mutateAsync();
      toast.success('รีเซ็ตเป็น Draft แล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'รีเซ็ตไม่สำเร็จ');
    }
  }

  async function handleBulk(status: 'PENDING' | 'CLAIMED' | 'PAID') {
    if (selected.size === 0) return;
    try {
      const r = await bulkMark.mutateAsync({ shareIds: [...selected], status });
      toast.success(`อัปเดต ${r.count} คนเป็น ${STATUS_TH[status]} (${status})`);
      if (r.billClosed) toast.success(AUTO_CLOSED_MSG);
      clearSelection();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สำเร็จ');
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 pb-24">
      {/* Amber header */}
      <header className="border-b border-amber-700 bg-gradient-to-r from-primary to-amber-500 px-4 py-4 text-white md:px-8 md:py-5">
        <button
          onClick={() => router.back()}
          className="-ml-1 mb-1 inline-flex items-center gap-1 px-1 py-1.5 text-xs text-white/80 hover:text-white"
        >
          <ArrowLeft className="h-3 w-3" />
          กลับ
        </button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold leading-tight">{bill.name}</h1>
            <p className="mt-0.5 text-sm text-white/80">
              {bill.event.name} · {formatThaiDateTime(bill.event.eventDate)}
            </p>
            {bill.status === 'SENT' && <AutoRemindNote bill={bill} pendingCount={stats.remindableCount} />}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Badge variant={STATUS_VARIANT[bill.status]} className="text-xs">
              {bill.status}
            </Badge>
            {bill.status === 'DRAFT' && (
              <>
                <Button
                  asChild
                  variant="secondary"
                  className="bg-white text-primary shadow hover:bg-amber-50"
                >
                  <Link href={`/bills/${id}/edit`}>
                    <Edit2 className="mr-1.5 h-4 w-4" /> Edit
                  </Link>
                </Button>
                <Button
                  onClick={handleSend}
                  disabled={send.isPending}
                  className="bg-stone-900 hover:bg-stone-800"
                >
                  <Send className="mr-1.5 h-4 w-4" />
                  {send.isPending ? 'กำลังส่ง…' : 'Send to Members'}
                </Button>
              </>
            )}
            {bill.status === 'SENT' && (
              <>
                {stats.remindableCount > 0 && (
                  <Button
                    variant="secondary"
                    className="bg-white text-primary shadow hover:bg-amber-50"
                    onClick={handleRemind}
                    disabled={remind.isPending}
                  >
                    <Megaphone className="mr-1.5 h-4 w-4" />
                    {remind.isPending ? 'กำลังส่ง…' : `ทวงเงิน (${stats.remindableCount})`}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="bg-white text-primary shadow hover:bg-amber-50"
                  onClick={handleReset}
                  disabled={reset.isPending}
                >
                  <RotateCcw className="mr-1.5 h-4 w-4" />
                  {reset.isPending ? 'กำลังรีเซ็ต…' : 'Reset to Draft'}
                </Button>
                <Button
                  onClick={handleClose}
                  disabled={close.isPending}
                  className="bg-stone-900 hover:bg-stone-800"
                >
                  <Lock className="mr-1.5 h-4 w-4" />
                  {close.isPending ? 'กำลังปิด…' : 'Close Bill'}
                </Button>
              </>
            )}
            {bill.status !== 'CLOSED' && (
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 hover:text-white"
                onClick={handleDelete}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="space-y-6 p-4 md:p-8">
        {/* Stats */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatBox
            icon={<DollarSign className="h-4 w-4" />}
            label="Total"
            value={formatBaht(bill.totalAmount)}
            sub={`${stats.totalShares} คน`}
            accent
          />
          <StatBox
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            label="Paid"
            value={formatBaht(stats.paidAmount)}
            sub={`${stats.paidCount}/${stats.totalShares}`}
            tint="emerald"
          />
          <StatBox
            icon={<Clock className="h-4 w-4 text-sky-600" />}
            label="Claimed (รอตรวจ)"
            value={formatBaht(stats.claimedAmount)}
            sub={`${stats.claimedCount} คน`}
            tint="sky"
          />
          <StatBox
            icon={<AlertCircle className="h-4 w-4 text-amber-600" />}
            label="Pending"
            value={formatBaht(stats.pendingAmount)}
            sub={`${stats.pendingCount} คน`}
            tint="amber"
          />
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <div className="flex items-center justify-between border-b p-4">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  onChange={toggleAll}
                />
                <h2 className="font-semibold">
                  Members
                  <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                    {bill.shares.length}
                  </span>
                </h2>
              </div>
              {selected.size === 0 && stats.claimedCount > 0 && (
                <p className="text-xs text-sky-700">
                  💡 มี {stats.claimedCount} claim รอตรวจ — เลือก row เพื่อ approve พร้อมกัน
                </p>
              )}
            </div>

            <ul className="divide-y">
              {bill.shares.map((s) => {
                const isSelected = selected.has(s.id);
                return (
                  <li
                    key={s.id}
                    className={cn(
                      'flex flex-wrap items-center gap-3 p-4 transition-colors',
                      isSelected && 'bg-primary/5',
                    )}
                  >
                    <Checkbox checked={isSelected} onChange={() => toggleOne(s.id)} />
                    <Avatar className="h-9 w-9">
                      {s.member.linePictureUrl && (
                        <AvatarImage
                          src={s.member.linePictureUrl}
                          alt={s.member.customName}
                        />
                      )}
                      <AvatarFallback>
                        {(s.member.customName || s.member.lineDisplayName)[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {s.member.customName || s.member.lineDisplayName}
                        </p>
                        <PaymentBadge status={s.paymentStatus} />
                        {s.member.isGuest ? (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                            แขก · ไม่มี LINE
                          </span>
                        ) : (
                          <PushBadge status={s.pushStatus} onRetry={() => retry.mutate(s.id)} />
                        )}
                        {!s.member.isGuest && s.member.oaFriend === false && (
                          <span
                            className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700"
                            title="ยังไม่ได้แอดเพื่อน OA — ข้อความ LINE จะส่งไม่ถึง ให้แจ้งเองหรือส่งบิลเข้ากลุ่ม"
                          >
                            ยังไม่แอด OA
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Shared {formatBaht(s.sharedAmount)} · Drink{' '}
                        {formatBaht(s.drinkAmount)}
                        {s.mixerAmount > 0 && <> · Mixer {formatBaht(s.mixerAmount)}</>}
                        {s.serviceAmount + s.vatAmount > 0 && <> · SC+VAT {formatBaht(s.serviceAmount + s.vatAmount)}</>}
                      </p>
                      <SlipInfo billId={id} share={s} />
                      {s.claimNote && (
                        <p className="mt-0.5 truncate text-[11px] italic text-sky-700">
                          📝 &quot;{s.claimNote}&quot;
                          {s.claimedAt && (
                            <span className="ml-1 text-stone-500">
                              · {formatThaiDateTime(s.claimedAt)}
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-lg font-bold tabular-nums text-primary">
                        {formatBaht(s.amount)}
                      </p>
                      <div className="hidden sm:block">
                        <RowActions
                          share={s}
                          onMark={(status, paidVia) =>
                            mark.mutate(
                              { shareId: s.id, status, paidVia },
                              { onSuccess: (r) => r.billClosed && toast.success(AUTO_CLOSED_MSG) },
                            )
                          }
                          onReject={() =>
                            setRejecting({
                              id: s.id,
                              name: s.member.customName || s.member.lineDisplayName,
                              amount: s.amount,
                            })
                          }
                          disabled={mark.isPending}
                        />
                      </div>
                    </div>
                    {/* Phone: actions get their own full-width line, bigger targets */}
                    <div className="w-full sm:hidden">
                        <RowActions
                          share={s}
                          onMark={(status, paidVia) =>
                            mark.mutate(
                              { shareId: s.id, status, paidVia },
                              { onSuccess: (r) => r.billClosed && toast.success(AUTO_CLOSED_MSG) },
                            )
                          }
                          onReject={() =>
                            setRejecting({
                              id: s.id,
                              name: s.member.customName || s.member.lineDisplayName,
                              amount: s.amount,
                            })
                          }
                          disabled={mark.isPending}
                        />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          <aside className="space-y-4">
            <Card>
              <div className="border-b p-4">
                <h2 className="font-semibold">📋 รายการ</h2>
              </div>
              <ul className="divide-y">
                {bill.items.map((it) => (
                  <li key={it.id} className="flex items-center justify-between p-3 text-sm">
                    <div>
                      <p className="font-medium">{it.name}</p>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {ITEM_TYPE_LABEL[it.itemType]}
                        {it.chargesExempt && ' · นอกร้าน ไม่คิด %'}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums">{formatBaht(it.price)}</span>
                  </li>
                ))}
              </ul>
              {(bill.serviceChargePercent > 0 || bill.vatPercent > 0) && (
                <div className="space-y-1 border-t p-3 text-sm text-muted-foreground">
                  {bill.serviceChargePercent > 0 && <p>+ ค่าบริการ {bill.serviceChargePercent}%</p>}
                  {bill.vatPercent > 0 && <p>+ VAT {bill.vatPercent}%</p>}
                  <p className="text-xs">คิดจากยอดของแต่ละคน</p>
                </div>
              )}
              <div className="flex items-center justify-between border-t bg-amber-50/60 p-3 text-base font-semibold">
                <span>รวม</span>
                <span className="font-mono tabular-nums text-primary">
                  {formatBaht(bill.totalAmount)}
                </span>
              </div>
            </Card>
          </aside>
        </div>
      </div>

      <RejectClaimDialog billId={id} share={rejecting} onClose={() => setRejecting(null)} />

      {/* Bulk action floating bar */}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white px-4 py-3 shadow-2xl md:px-8 md:py-4">
          <div className="mx-auto flex flex-wrap items-center gap-2 sm:max-w-5xl sm:flex-nowrap sm:gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                {selected.size}
              </span>
              <p className="text-sm font-medium">
                เลือก {selected.size}/{bill.shares.length}
              </p>
              <p className="font-mono text-xs text-muted-foreground">
                · {formatBaht(selectedShares.reduce((sum, s) => sum + s.amount, 0))}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleBulk('PAID')}
                disabled={bulkMark.isPending}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Mark as Paid
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleBulk('PENDING')}
                disabled={bulkMark.isPending}
              >
                Reset to Pending
              </Button>
              <Button size="sm" variant="ghost" onClick={clearSelection}>
                <X className="mr-1 h-4 w-4" />
                Clear
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** One-line status of the automatic reminder sent AUTO_REMIND_DAYS after the bill went out. */
function AutoRemindNote({
  bill,
  pendingCount,
}: {
  bill: { autoRemindDueAt: string | null; autoRemindedAt: string | null };
  pendingCount: number;
}) {
  let text: string | null = null;
  if (bill.autoRemindedAt) text = `ทวงอัตโนมัติแล้ว ${formatThaiDateTime(bill.autoRemindedAt)}`;
  else if (bill.autoRemindDueAt && pendingCount > 0) {
    text = `ระบบจะทวงคนที่ยังไม่จ่ายให้อัตโนมัติ ${formatThaiDateTime(bill.autoRemindDueAt)}`;
  }
  if (!text) return null;
  return (
    <p className="mt-1 inline-flex items-center gap-1 text-xs text-white/80">
      <Megaphone className="h-3 w-3" />
      {text}
    </p>
  );
}

function StatBox({
  icon,
  label,
  value,
  sub,
  accent,
  tint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
  tint?: 'emerald' | 'sky' | 'amber';
}) {
  const tintBg = {
    emerald: 'bg-emerald-50 border-emerald-100',
    sky: 'bg-sky-50 border-sky-100',
    amber: 'bg-amber-50 border-amber-100',
  };
  return (
    <Card
      className={cn(
        accent
          ? 'bg-gradient-to-br from-primary to-amber-600 text-white shadow-md'
          : tint
            ? tintBg[tint]
            : 'bg-white',
      )}
    >
      <div className="p-4">
        <div
          className={cn(
            'flex items-center gap-1.5 text-xs',
            accent ? 'text-white/90' : 'text-muted-foreground',
          )}
        >
          {icon}
          <span>{label}</span>
        </div>
        <p
          className={cn(
            'mt-1 font-mono text-xl font-bold tabular-nums',
            accent ? 'text-white' : 'text-stone-900',
          )}
        >
          {value}
        </p>
        <p
          className={cn('mt-0.5 text-[11px]', accent ? 'text-white/80' : 'text-muted-foreground')}
        >
          {sub}
        </p>
      </div>
    </Card>
  );
}

function PaymentBadge({ status }: { status: 'PENDING' | 'CLAIMED' | 'PAID' }) {
  if (status === 'PAID') return <Badge variant="success">Paid</Badge>;
  if (status === 'CLAIMED') return <Badge variant="warning">📨 Claimed</Badge>;
  return <Badge variant="outline">Pending</Badge>;
}

function PushBadge({
  status,
  onRetry,
}: {
  status: 'PENDING' | 'SENT' | 'FAILED';
  onRetry: () => void;
}) {
  if (status === 'SENT')
    return (
      <span className="text-[10px] text-emerald-600" title="LINE Push sent">
        📨✓
      </span>
    );
  if (status === 'FAILED')
    return (
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-0.5 text-[10px] text-rose-600 hover:underline"
        title="Push failed — click to retry"
      >
        ⚠ <RefreshCcw className="h-2.5 w-2.5" />
      </button>
    );
  return null;
}

function RowActions({
  share,
  onMark,
  onReject,
  disabled,
}: {
  share: { id: string; paymentStatus: 'PENDING' | 'CLAIMED' | 'PAID'; paidVia: 'TRANSFER' | 'CASH' | null };
  onMark: (status: 'PENDING' | 'CLAIMED' | 'PAID', paidVia?: 'TRANSFER' | 'CASH') => void;
  onReject: () => void;
  disabled: boolean;
}) {
  if (share.paymentStatus === 'PAID') {
    return (
      <div className="mt-1 flex items-center justify-end gap-1">
        {share.paidVia && (
          <span className="text-[11px] text-stone-500">{share.paidVia === 'CASH' ? '💵 เงินสด' : '🏦 โอน'}</span>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-9 text-xs text-stone-500 sm:h-7 sm:text-[11px]"
          onClick={() => onMark('PENDING')}
          disabled={disabled}
        >
          Reset
        </Button>
      </div>
    );
  }
  if (share.paymentStatus === 'CLAIMED') {
    return (
      <div className="mt-1 flex gap-1">
        <Button
          size="sm"
          className="h-9 bg-emerald-600 px-3 text-xs hover:bg-emerald-700 sm:h-7 sm:px-2 sm:text-[11px]"
          onClick={() => onMark('PAID', 'TRANSFER')}
          disabled={disabled}
        >
          ✓ Confirm
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9 px-3 text-xs sm:h-7 sm:px-2 sm:text-[11px]"
          onClick={onReject}
          disabled={disabled}
          title="ไม่ผ่าน — แจ้งผู้ใช้ทาง LINE"
        >
          ✗
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-1 flex justify-end gap-1">
      <Button
        size="sm"
        variant="outline"
        className="h-9 px-3 text-xs sm:h-7 sm:px-2 sm:text-[11px]"
        onClick={() => onMark('PAID', 'CASH')}
        disabled={disabled}
        title="ได้รับเงินสดแล้ว"
      >
        💵 เงินสด
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-9 px-3 text-xs sm:h-7 sm:px-2 sm:text-[11px]"
        onClick={() => onMark('PAID', 'TRANSFER')}
        disabled={disabled}
        title="เห็นยอดโอนเข้าแล้ว (ไม่ได้แนบสลิป)"
      >
        ✓ โอนแล้ว
      </Button>
    </div>
  );
}

/** Slip verification result: auto-confirmed badge, or review reason + image link. */
function SlipInfo({
  billId,
  share,
}: {
  billId: string;
  share: {
    id: string;
    slipCheck: 'AUTO_OK' | 'NEEDS_REVIEW' | null;
    slipReviewReason: string | null;
    slipAmount: number | null;
    slipImagePath: string | null;
  };
}) {
  const slipUrl = useSlipImageUrl(billId);
  if (!share.slipCheck) return null;

  if (share.slipCheck === 'AUTO_OK') {
    return (
      <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
        🤖 ระบบตรวจสลิปแล้ว
        {share.slipAmount !== null && <> · {formatBaht(share.slipAmount)}</>}
      </p>
    );
  }

  async function openSlip() {
    // Open the tab synchronously so popup blockers allow it, then point it at the signed URL.
    const tab = window.open('', '_blank');
    try {
      const { url } = await slipUrl.mutateAsync(share.id);
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      toast.error(err instanceof Error ? err.message : 'เปิดรูปสลิปไม่ได้');
    }
  }

  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-amber-700">
      <span>⚠️ รอตรวจสลิป{share.slipReviewReason && `: ${share.slipReviewReason}`}</span>
      {share.slipImagePath && (
        <button
          type="button"
          onClick={openSlip}
          disabled={slipUrl.isPending}
          className="font-medium text-primary underline underline-offset-2"
        >
          ดูสลิป
        </button>
      )}
    </div>
  );
}

const REJECT_REASONS = ['ไม่พบยอดโอนเข้าบัญชี', 'ยอดโอนไม่ครบ', 'สลิปไม่ชัด', 'สลิปไม่ใช่ของบิลนี้'];

/** Reject a claimed payment with an optional reason — the member is notified on LINE. */
function RejectClaimDialog({
  billId,
  share,
  onClose,
}: {
  billId: string;
  share: { id: string; name: string; amount: number } | null;
  onClose: () => void;
}) {
  const reject = useRejectClaim(billId);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (share) setReason('');
  }, [share]);

  async function handleReject() {
    if (!share) return;
    try {
      const r = await reject.mutateAsync({ shareId: share.id, reason: reason.trim() || null });
      if (r.pushed) toast.success(`ตีกลับแล้ว และแจ้ง ${share.name} ทาง LINE แล้ว`);
      else toast.warning(`ตีกลับแล้ว แต่ส่งข้อความ LINE ไม่สำเร็จ — แจ้ง ${share.name} เองด้วยนะ`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ตีกลับไม่สำเร็จ');
    }
  }

  return (
    <Dialog open={!!share} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>สลิปไม่ผ่าน — ตีกลับ</DialogTitle>
        </DialogHeader>
        {share && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              <span className="font-semibold text-foreground">{share.name}</span> (
              {formatBaht(share.amount)}) จะกลับไปเป็น &quot;รอชำระ&quot; แล้วระบบจะส่ง LINE
              บอกให้ส่งสลิปใหม่
            </p>
            <div className="flex flex-wrap gap-1.5">
              {REJECT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs transition',
                    reason === r ? 'border-primary bg-primary/10 text-primary' : 'hover:border-primary/40',
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 200))}
              placeholder="เหตุผล (ไม่ใส่ก็ได้) จะแสดงในข้อความ LINE ที่ส่งไป"
              rows={3}
              className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="destructive" onClick={handleReject} disabled={reject.isPending}>
            {reject.isPending ? 'กำลังส่ง…' : 'ตีกลับ + แจ้งผู้ใช้'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
