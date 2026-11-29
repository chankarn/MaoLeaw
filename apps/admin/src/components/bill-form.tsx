// File: apps/admin/src/components/bill-form.tsx
'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, ChevronDown, ChevronUp, Combine, Plus, Sparkles, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BANK_OPTIONS, billGrandTotal, calculateBill, mergeDuplicateItems, type BankCode, type BillItemType, type DrinkChoice, type PaymentType } from '@maoleaw/shared';
import { useEventAttendees, useEventsForBill } from '@/hooks/use-events';
import { AttendeesCard } from '@/components/attendees-card';
import { MAX_RECEIPT_IMAGES, useCreateBill, useReadReceipt, useUpdateBill } from '@/hooks/use-bills';
import { compressImage } from '@/lib/image';
import { cn, formatBaht } from '@/lib/utils';

interface RowState {
  tempId: string;
  name: string;
  price: number | '';
  itemType: BillItemType;
  extraMemberIds: string[];
  customMemberIds: string[];
  expanded: boolean;
  /** Bought outside the venue — no service charge / VAT. */
  chargesExempt?: boolean;
  /** Filled in from a receipt photo and the AI wasn't sure about the type. */
  aiUnsure?: boolean;
}

function newRow(itemType: BillItemType = 'SHARED'): RowState {
  return { tempId: crypto.randomUUID(), name: '', price: '', itemType, extraMemberIds: [], customMemberIds: [], expanded: false };
}

/** Members who share an item by default, based purely on item type (not used for CUSTOM). */
function defaultMemberIdsForType(
  type: Exclude<BillItemType, 'CUSTOM'>,
  attendees: { memberId: string; drinkChoice: DrinkChoice }[],
): string[] {
  switch (type) {
    case 'SHARED':
      return attendees.map((a) => a.memberId);
    case 'LIQUOR':
      return attendees.filter((a) => a.drinkChoice === 'LIQUOR').map((a) => a.memberId);
    case 'BEER':
      return attendees.filter((a) => a.drinkChoice === 'BEER').map((a) => a.memberId);
    case 'MIXER':
      return attendees.filter((a) => a.drinkChoice !== 'BEER').map((a) => a.memberId);
  }
}

export interface BillFormInitial {
  id: string;
  name: string;
  eventId: string;
  eventName: string;
  paymentType: PaymentType;
  promptpayId: string | null;
  bankCode: BankCode | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  serviceChargePercent?: number;
  vatPercent?: number;
  items: Array<{
    name: string;
    price: number;
    itemType: BillItemType;
    extraMemberIds: string[];
    customMemberIds: string[];
    chargesExempt?: boolean;
    sortOrder: number;
  }>;
}

interface Props {
  /** Provide for edit mode. Omit for create mode. */
  initial?: BillFormInitial;
  /** Used only in create mode to pre-select an event. */
  presetEventId?: string;
}

export function BillForm({ initial, presetEventId = '' }: Props) {
  const router = useRouter();
  const editing = !!initial;

  const [eventId, setEventId] = useState(initial?.eventId ?? presetEventId);
  const [billName, setBillName] = useState(initial?.name ?? '');
  const [paymentType, setPaymentType] = useState<PaymentType>(initial?.paymentType ?? 'PROMPTPAY');
  const [promptpayId, setPromptpayId] = useState(initial?.promptpayId ?? '');
  const [bankCode, setBankCode] = useState<BankCode | ''>(initial?.bankCode ?? '');
  const [bankAccountNumber, setBankAccountNumber] = useState(initial?.bankAccountNumber ?? '');
  const [bankAccountName, setBankAccountName] = useState(initial?.bankAccountName ?? '');
  // null = not charged; otherwise the % (applied to each person's own subtotal)
  const [servicePct, setServicePct] = useState<number | '' | null>(initial?.serviceChargePercent || null);
  const [vatPct, setVatPct] = useState<number | '' | null>(initial?.vatPercent || null);
  const charges = useMemo(
    () => ({
      serviceChargePercent: typeof servicePct === 'number' ? servicePct : 0,
      vatPercent: typeof vatPct === 'number' ? vatPct : 0,
    }),
    [servicePct, vatPct],
  );
  const chargesValid = [servicePct, vatPct].every((v) => v === null || (typeof v === 'number' && v >= 0 && v <= 30));
  const [rows, setRows] = useState<RowState[]>(
    initial?.items.length
      ? initial.items.map((it) => ({
          tempId: crypto.randomUUID(),
          name: it.name,
          price: it.price,
          itemType: it.itemType,
          extraMemberIds: it.extraMemberIds ?? [],
          customMemberIds: it.customMemberIds ?? [],
          chargesExempt: it.chargesExempt ?? false,
          expanded: false,
        }))
      : [newRow()],
  );

  const events = useEventsForBill();
  const attendees = useEventAttendees(eventId || undefined);
  const create = useCreateBill();
  const update = useUpdateBill(initial?.id ?? '');

  const submitting = create.isPending || update.isPending;
  const readReceipt = useReadReceipt();
  const duplicateCount = useMemo(() => mergeDuplicateItems(rows).merged, [rows]);

  function handleMergeDuplicates() {
    const { items, merged } = mergeDuplicateItems(rows);
    setRows(items);
    toast.success(`รวมรายการซ้ำแล้ว ${merged} แถว`);
  }
  const receiptInput = useRef<HTMLInputElement>(null);

  async function handleReceipts(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;
    if (files.length > MAX_RECEIPT_IMAGES) {
      toast.error(`เลือกได้ครั้งละไม่เกิน ${MAX_RECEIPT_IMAGES} รูป ที่เหลือกดอ่านอีกรอบได้`);
      if (receiptInput.current) receiptInput.current.value = '';
      return;
    }
    try {
      const result = await readReceipt.mutateAsync(await Promise.all(files.map((f) => compressImage(f))));
      const aiRows: RowState[] = result.items.map((it) => ({
        ...newRow(it.itemType),
        name: it.name,
        price: it.price,
        aiUnsure: !it.confident,
      }));
      if (aiRows.length > 0) {
        // Replace the untouched blank row(s) of a fresh form; otherwise append.
        setRows((rs) => {
          const kept = rs.filter((r) => r.name.trim() || r.price !== '');
          return [...kept, ...aiRows];
        });
        const unsure = aiRows.filter((r) => r.aiUnsure).length;
        toast.success(
          `เพิ่ม ${aiRows.length} รายการจาก ${files.length} รูป${unsure ? ` (ตรวจประเภท ${unsure} รายการที่ไฮไลต์)` : ''}`,
        );
      }
      if (result.serviceChargePercent) setServicePct(result.serviceChargePercent);
      if (result.vatPercent) setVatPct(result.vatPercent);
      for (const w of result.warnings) toast.warning(w, { duration: 8000 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'อ่านใบเสร็จไม่สำเร็จ');
    } finally {
      if (receiptInput.current) receiptInput.current.value = '';
    }
  }

  const total = useMemo(
    () => rows.reduce((s, r) => s + (typeof r.price === 'number' ? r.price : 0), 0),
    [rows],
  );
  const exemptTotal = useMemo(
    () => rows.reduce((s, r) => s + (r.chargesExempt && typeof r.price === 'number' ? r.price : 0), 0),
    [rows],
  );
  const hasCharges = servicePct !== null || vatPct !== null;

  const preview = useMemo(() => {
    if (!attendees.data) return null;
    const items = rows
      .filter((r) => r.name.trim() && typeof r.price === 'number' && r.price > 0)
      .map((r) => ({
        id: r.tempId,
        price: r.price as number,
        itemType: r.itemType,
        extraMemberIds: r.extraMemberIds,
        customMemberIds: r.customMemberIds,
        chargesExempt: !!r.chargesExempt,
      }));
    if (items.length === 0) return null;
    try {
      return calculateBill(
        items,
        attendees.data.map((a) => ({ memberId: a.memberId, drinkChoice: a.drinkChoice })),
        charges,
      );
    } catch {
      return null;
    }
  }, [rows, attendees.data, charges]);

  const paymentValid =
    paymentType === 'PROMPTPAY'
      ? /^[0-9]{10,15}$/.test(promptpayId.trim())
      : !!bankCode && !!bankAccountNumber.trim() && !!bankAccountName.trim();

  const canSubmit =
    !!eventId &&
    !!billName.trim() &&
    rows.every((r) => {
      if (!r.name.trim() || typeof r.price !== 'number' || r.price < 0) return false;
      if (r.itemType === 'CUSTOM' && r.customMemberIds.length === 0) return false;
      return true;
    }) &&
    total > 0 &&
    chargesValid &&
    paymentValid &&
    !submitting;

  async function handleSave(send: boolean) {
    if (!canSubmit) return;
    const items = rows.map((r, idx) => ({
      name: r.name.trim(),
      price: r.price as number,
      itemType: r.itemType,
      extraMemberIds: r.extraMemberIds,
      customMemberIds: r.customMemberIds,
      chargesExempt: !!r.chargesExempt,
      sortOrder: idx,
    }));
    const paymentFields =
      paymentType === 'PROMPTPAY'
        ? { paymentType: 'PROMPTPAY' as const, promptpayId: promptpayId.trim() }
        : {
            paymentType: 'BANK' as const,
            bankCode: bankCode as BankCode,
            bankAccountNumber: bankAccountNumber.trim(),
            bankAccountName: bankAccountName.trim(),
          };

    try {
      if (editing) {
        await update.mutateAsync({ name: billName.trim(), items, ...charges, ...paymentFields });
        toast.success('อัปเดต bill แล้ว');
        if (send) {
          router.push(`/bills/${initial!.id}?action=send`);
        } else {
          router.push(`/bills/${initial!.id}`);
        }
      } else {
        const bill = (await create.mutateAsync({ eventId, name: billName.trim(), items, ...charges, ...paymentFields })) as {
          id: string;
        };
        if (send) {
          router.push(`/bills/${bill.id}?action=send`);
        } else {
          toast.success('บันทึก Draft แล้ว');
          router.push(`/bills/${bill.id}`);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  }

  function updateRow(idx: number, patch: Partial<RowState>) {
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function removeRow(idx: number) {
    setRows((rs) => rs.filter((_, i) => i !== idx));
  }

  return (
    <div className="p-4 md:p-8">
      <h1 className="mb-6 text-2xl font-semibold">{editing ? 'Edit Bill' : 'Create Bill'}</h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="space-y-6 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>ชื่อบิล</Label>
              <Input
                value={billName}
                onChange={(e) => setBillName(e.target.value)}
                placeholder="เช่น งานรุ่น 35 - ร้านเฮง"
                maxLength={100}
              />
            </div>
            <div className="space-y-2">
              <Label>Event</Label>
              {editing ? (
                <Input value={initial!.eventName} disabled />
              ) : (
                <Select value={eventId} onValueChange={setEventId}>
                  <SelectTrigger>
                    <SelectValue placeholder="เลือก event" />
                  </SelectTrigger>
                  <SelectContent>
                    {events.data?.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {/* ─── Payment section ─── */}
          <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <h2 className="font-semibold">ช่องทางชำระเงิน</h2>
            <div className="flex gap-3">
              {(['PROMPTPAY', 'BANK'] as PaymentType[]).map((pt) => (
                <label
                  key={pt}
                  className={cn(
                    'flex flex-1 cursor-pointer items-center gap-2 rounded-md border p-3 text-sm transition-colors',
                    paymentType === pt ? 'border-primary bg-primary/5 font-medium' : 'bg-card',
                  )}
                >
                  <input
                    type="radio"
                    name="paymentType"
                    value={pt}
                    checked={paymentType === pt}
                    onChange={() => setPaymentType(pt)}
                    className="accent-primary"
                  />
                  {pt === 'PROMPTPAY' ? '📱 PromptPay' : '🏦 โอนธนาคาร'}
                </label>
              ))}
            </div>

            {paymentType === 'PROMPTPAY' ? (
              <div className="space-y-2">
                <Label htmlFor="ppid">หมายเลข PromptPay</Label>
                <Input
                  id="ppid"
                  type="tel"
                  inputMode="numeric"
                  className="font-mono"
                  placeholder="เช่น 0812345678 หรือ 1234567890123"
                  value={promptpayId}
                  onChange={(e) => setPromptpayId(e.target.value.replace(/[^0-9]/g, '').slice(0, 15))}
                  maxLength={15}
                />
                <p className="text-xs text-muted-foreground">เบอร์ 10 หลัก หรือบัตรประชาชน 13 หลัก</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>ธนาคาร</Label>
                  <Select value={bankCode} onValueChange={(v) => setBankCode(v as BankCode)}>
                    <SelectTrigger>
                      <SelectValue placeholder="เลือกธนาคาร" />
                    </SelectTrigger>
                    <SelectContent>
                      {BANK_OPTIONS.map((b) => (
                        <SelectItem key={b.value} value={b.value}>
                          {b.label}
                          <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                            {b.short}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acctNo">เลขบัญชี</Label>
                  <Input
                    id="acctNo"
                    type="tel"
                    inputMode="numeric"
                    className="font-mono"
                    placeholder="เช่น 1234567890"
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9-]/g, '').slice(0, 30))}
                    maxLength={30}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acctName">ชื่อบัญชี</Label>
                  <Input
                    id="acctName"
                    placeholder="เช่น นาย สมชาย ใจดี"
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value.slice(0, 100))}
                    maxLength={100}
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">รายการ</h2>
              <div className="flex gap-2">
                <input
                  ref={receiptInput}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => handleReceipts(e.target.files)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => receiptInput.current?.click()}
                  disabled={readReceipt.isPending}
                >
                  <Camera className="mr-1.5 h-4 w-4" />
                  {readReceipt.isPending ? 'AI กำลังอ่าน…' : 'อ่านจากรูปบิล'}
                </Button>
                {duplicateCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleMergeDuplicates}
                    title="รวมแถวที่ชื่อและประเภทเดียวกัน (และคนร่วมหารชุดเดียวกัน) เป็นแถวเดียว"
                  >
                    <Combine className="mr-1.5 h-4 w-4" />
                    รวมรายการซ้ำ ({duplicateCount})
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setRows([...rows, newRow()])}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  เพิ่มรายการ
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="hidden grid-cols-[1fr_110px_150px_140px_40px] gap-2 px-1 text-xs text-muted-foreground sm:grid">
                <span>ชื่อ</span>
                <span>ราคา (฿)</span>
                <span>ประเภท</span>
                <span>ร่วมหาร</span>
                <span />
              </div>

              {rows.map((r, idx) => {
                const isCustom = r.itemType === 'CUSTOM';
                const isShared = r.itemType === 'SHARED';

                const baseIds = attendees.data && !isCustom
                  ? defaultMemberIdsForType(r.itemType as Exclude<BillItemType, 'CUSTOM'>, attendees.data)
                  : [];
                const baseSet = new Set(baseIds);
                const eligibleCount = isCustom
                  ? r.customMemberIds.length
                  : new Set([...baseIds, ...r.extraMemberIds]).size;
                const candidateExtras = (attendees.data ?? []).filter((a) => !baseSet.has(a.memberId));

                // Button is clickable for CUSTOM (always show picker) or when there are extras to add.
                const canExpand = !!attendees.data && (isCustom || candidateExtras.length > 0);

                return (
                  <div
                    key={r.tempId}
                    className={cn('space-y-2', r.aiUnsure && 'rounded-md bg-amber-50 p-2 ring-1 ring-amber-300')}
                  >
                    {r.aiUnsure && (
                      <p className="flex items-center gap-1 text-[11px] text-amber-700">
                        <Sparkles className="h-3 w-3" />
                        AI ไม่แน่ใจประเภทของรายการนี้ ช่วยเช็คอีกที
                      </p>
                    )}
                    {/* Phone: name · price · delete / type · people. sm+: one row. */}
                    <div className="grid grid-cols-6 gap-2 sm:grid-cols-[1fr_110px_150px_140px_40px]">
                      <Input
                        className="col-span-3 sm:col-span-1"
                        value={r.name}
                        onChange={(e) => updateRow(idx, { name: e.target.value })}
                        placeholder="ชื่อรายการ"
                        maxLength={100}
                      />
                      <Input
                        className="col-span-2 sm:col-span-1"
                        type="number"
                        inputMode="numeric"
                        placeholder="ราคา"
                        min={0}
                        value={r.price === '' ? '' : r.price}
                        onChange={(e) =>
                          updateRow(idx, {
                            price: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                      <Select
                        value={r.itemType}
                        onValueChange={(v) =>
                          updateRow(idx, {
                            itemType: v as BillItemType,
                            extraMemberIds: [],
                            customMemberIds: [],
                            expanded: v === 'CUSTOM',
                            aiUnsure: false,
                          })
                        }
                      >
                        <SelectTrigger className="order-2 col-span-3 sm:order-none sm:col-span-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LIQUOR">🥃 เหล้า</SelectItem>
                          <SelectItem value="BEER">🍺 เบียร์</SelectItem>
                          <SelectItem value="MIXER">🧊 มิกเซอร์</SelectItem>
                          <SelectItem value="SHARED">👥 หารทุกคน</SelectItem>
                          <SelectItem value="CUSTOM">✏️ เลือกเอง</SelectItem>
                        </SelectContent>
                      </Select>

                      {isShared ? (
                        // SHARED — read-only count, no picker needed
                        <div className="order-3 col-span-3 flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 text-sm text-muted-foreground sm:order-none sm:col-span-1">
                          <Users className="h-3.5 w-3.5" />
                          <span className="font-mono tabular-nums">{eligibleCount}</span>
                          <span className="text-xs">คน</span>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant={isCustom && r.customMemberIds.length === 0 ? 'destructive' : 'outline'}
                          size="sm"
                          onClick={() => updateRow(idx, { expanded: !r.expanded })}
                          disabled={!canExpand}
                          className="order-3 col-span-3 h-10 justify-start gap-1.5 px-2 sm:order-none sm:col-span-1 sm:h-9"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span className="font-mono tabular-nums">{eligibleCount}</span>
                          <span className="text-xs text-muted-foreground">คน</span>
                          {!isCustom && r.extraMemberIds.length > 0 && (
                            <span className="ml-auto rounded bg-drink-mixer/15 px-1 text-[10px] font-medium text-drink-mixer">
                              +{r.extraMemberIds.length}
                            </span>
                          )}
                          {canExpand &&
                            (r.expanded ? (
                              <ChevronUp className="ml-auto h-3.5 w-3.5 opacity-60" />
                            ) : (
                              <ChevronDown className="ml-auto h-3.5 w-3.5 opacity-60" />
                            ))}
                        </Button>
                      )}

                      <Button
                        className="order-1 w-full sm:order-none sm:w-10"
                        variant="ghost"
                        size="icon"
                        aria-label="ลบรายการ"
                        onClick={() => removeRow(idx)}
                        disabled={rows.length === 1}
                        type="button"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    {hasCharges && (
                      <label className="flex w-fit cursor-pointer items-center gap-2 pl-1 text-xs text-muted-foreground">
                        <Checkbox
                          checked={!!r.chargesExempt}
                          onChange={() => updateRow(idx, { chargesExempt: !r.chargesExempt })}
                        />
                        ซื้อมาจากนอกร้าน (ไม่คิดค่าบริการ / VAT)
                      </label>
                    )}

                    {/* ── Extras picker (LIQUOR / BEER / MIXER) ── */}
                    {r.expanded && !isCustom && candidateExtras.length > 0 && (
                      <div className="ml-1 rounded-md border bg-muted/30 p-3">
                        <p className="mb-2 text-xs font-medium text-muted-foreground">
                          เพิ่มคนเข้ารายการนี้เป็นพิเศษ — คน default ตามประเภท
                          ({baseIds.length} คน) ร่วมหารอยู่แล้ว
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {candidateExtras.map((a) => {
                            const checked = r.extraMemberIds.includes(a.memberId);
                            return (
                              <label
                                key={a.memberId}
                                className={cn(
                                  'flex cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-1.5 text-sm transition-colors',
                                  checked && 'border-drink-mixer bg-drink-mixer/5',
                                )}
                              >
                                <Checkbox
                                  checked={checked}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      extraMemberIds: e.target.checked
                                        ? [...r.extraMemberIds, a.memberId]
                                        : r.extraMemberIds.filter((id) => id !== a.memberId),
                                    })
                                  }
                                />
                                <span>{a.name}</span>
                                <span className="text-xs text-muted-foreground">
                                  ({drinkLabel(a.drinkChoice)})
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* ── Custom picker (CUSTOM) ── */}
                    {r.expanded && isCustom && (attendees.data ?? []).length > 0 && (
                      <div className="ml-1 rounded-md border border-primary/20 bg-primary/5 p-3">
                        <p className="mb-2 text-xs font-medium text-muted-foreground">
                          เลือกคนที่ร่วมหารรายการนี้ (ต้องเลือกอย่างน้อย 1 คน)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(attendees.data ?? []).map((a) => {
                            const checked = r.customMemberIds.includes(a.memberId);
                            return (
                              <label
                                key={a.memberId}
                                className={cn(
                                  'flex cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-1.5 text-sm transition-colors',
                                  checked && 'border-primary bg-primary/5',
                                )}
                              >
                                <Checkbox
                                  checked={checked}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      customMemberIds: e.target.checked
                                        ? [...r.customMemberIds, a.memberId]
                                        : r.customMemberIds.filter((id) => id !== a.memberId),
                                    })
                                  }
                                />
                                <span>{a.name}</span>
                                <span className="text-xs text-muted-foreground">
                                  ({drinkLabel(a.drinkChoice)})
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        {r.customMemberIds.length === 0 && (
                          <p className="mt-2 text-xs text-destructive">ยังไม่ได้เลือกใคร</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-md border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">
              ค่าบริการ / VAT คิดเป็น % จากยอดของแต่ละคน (VAT คิดทบบนค่าบริการ แบบใบเสร็จร้านไทย) — ไม่ต้องใส่เป็นรายการ
            </p>
            <div className="flex flex-wrap gap-2">
              <ChargeInput label="ค่าบริการ" value={servicePct} suggested={10} onChange={setServicePct} />
              <ChargeInput label="VAT" value={vatPct} suggested={7} onChange={setVatPct} />
            </div>
          </div>

          <div className="space-y-1 border-t pt-4">
            {(charges.serviceChargePercent > 0 || charges.vatPercent > 0) && (
              <>
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>ยอดรายการ</span>
                  <span className="font-mono tabular-nums">{formatBaht(total)}</span>
                </div>
                {exemptTotal > 0 && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>· ในนั้นซื้อนอกร้าน (ไม่คิด %)</span>
                    <span className="font-mono tabular-nums">{formatBaht(exemptTotal)}</span>
                  </div>
                )}
                {charges.serviceChargePercent > 0 && (
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>+ ค่าบริการ {charges.serviceChargePercent}%</span>
                    <span className="font-mono tabular-nums">
                      {formatBaht(Math.round(((total - exemptTotal) * charges.serviceChargePercent) / 100))}
                    </span>
                  </div>
                )}
                {charges.vatPercent > 0 && (
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>+ VAT {charges.vatPercent}%</span>
                    <span className="font-mono tabular-nums">
                      {formatBaht(
                        billGrandTotal(total, charges, exemptTotal) -
                          total -
                          Math.round(((total - exemptTotal) * charges.serviceChargePercent) / 100),
                      )}
                    </span>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between text-lg">
              <span className="font-semibold">รวม</span>
              <span className="font-mono font-semibold tabular-nums">{formatBaht(billGrandTotal(total, charges, exemptTotal))}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              ยกเลิก
            </Button>
            <Button variant="outline" disabled={!canSubmit} onClick={() => handleSave(false)}>
              {editing ? 'บันทึก' : 'บันทึก Draft'}
            </Button>
            <Button disabled={!canSubmit} onClick={() => handleSave(true)}>
              บันทึก + ส่งให้สมาชิก
            </Button>
          </div>
        </Card>

        <aside className="space-y-4">
          {eventId && attendees.data && (
            <AttendeesCard
              eventId={eventId}
              attendees={attendees.data}
              onRemoved={(memberId) =>
                setRows((rs) =>
                  rs.map((r) => ({
                    ...r,
                    extraMemberIds: r.extraMemberIds.filter((id) => id !== memberId),
                    customMemberIds: r.customMemberIds.filter((id) => id !== memberId),
                  })),
                )
              }
            />
          )}
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Preview การคิดเงิน</h3>
            {!eventId ? (
              <p className="text-sm text-muted-foreground">เลือก event เพื่อดู preview</p>
            ) : !attendees.data ? (
              <p className="text-sm text-muted-foreground">กำลังโหลด…</p>
            ) : attendees.data.length === 0 ? (
              <p className="text-sm text-amber-600">⚠️ ยังไม่มีผู้เข้าร่วม event นี้ กด &quot;เพิ่มคน&quot; ด้านบนได้</p>
            ) : !preview ? (
              <p className="text-sm text-muted-foreground">กรอกรายการเพื่อดู preview</p>
            ) : (
              <>
                <ul className="space-y-2 text-sm">
                  {preview.shares.map((s) => {
                    const a = attendees.data?.find((x) => x.memberId === s.memberId);
                    return (
                      <li key={s.memberId} className="flex items-center justify-between border-b pb-2 last:border-0">
                        <span className="truncate">{a?.name ?? s.memberId.slice(0, 8)}</span>
                        <span className="font-mono font-medium tabular-nums">{formatBaht(s.amount)}</span>
                      </li>
                    );
                  })}
                </ul>
                {preview.warnings.length > 0 && (
                  <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                    ⚠️ {preview.warnings.join(', ')}
                  </div>
                )}
              </>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** Off → "+ ค่าบริการ" button; on → % input with a remove button. */
function ChargeInput({
  label,
  value,
  suggested,
  onChange,
}: {
  label: string;
  value: number | '' | null;
  suggested: number;
  onChange: (v: number | '' | null) => void;
}) {
  if (value === null) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => onChange(suggested)}>
        <Plus className="mr-1 h-3.5 w-3.5" /> {label}
      </Button>
    );
  }
  const invalid = value === '' || value < 0 || value > 30;
  return (
    <div className={cn('flex items-center gap-1.5 rounded-md border bg-white py-1 pl-3 pr-1 text-sm', invalid && 'border-destructive')}>
      <span>{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        max={30}
        step={0.5}
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        className="h-8 w-16 text-right"
        aria-label={`${label} (%)`}
      />
      <span className="text-muted-foreground">%</span>
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`เอา${label}ออก`} onClick={() => onChange(null)}>
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function drinkLabel(c: DrinkChoice): string {
  return c === 'LIQUOR' ? 'เหล้า' : c === 'BEER' ? 'เบียร์' : 'ไม่กิน';
}
