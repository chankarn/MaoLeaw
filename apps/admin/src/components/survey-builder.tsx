'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Copy, ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  surveyInputSchema,
  type AdminSurveyDto,
  type SurveyAudience,
  type SurveyInput,
  type SurveyQuestionType,
} from '@maoleaw/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useEventAttendees } from '@/hooks/use-events';
import { uploadSurveyImage, useMemberOptions, useSaveSurvey } from '@/hooks/use-surveys';
import { compressImage } from '@/lib/image';
import { cn } from '@/lib/utils';

interface OptionState {
  key: string;
  label: string;
  imagePath: string | null;
  imageUrl: string | null;
}
interface QuestionState {
  key: string;
  type: SurveyQuestionType;
  title: string;
  description: string;
  imagePath: string | null;
  imageUrl: string | null;
  required: boolean;
  minSelect: number | '';
  maxSelect: number | '';
  options: OptionState[];
}

const TYPE_LABEL: Record<SurveyQuestionType, string> = {
  SINGLE: 'เลือกได้ 1 ข้อ',
  MULTI: 'เลือกได้หลายข้อ',
  SHORT: 'ข้อความสั้น',
  LONG: 'ข้อความยาว',
};
const AUDIENCE: { value: SurveyAudience; label: string }[] = [
  { value: 'ATTENDEES', label: 'ทุกคนที่เข้าร่วมงาน' },
  { value: 'SELECTED', label: 'เลือกเอง' },
  { value: 'ALL_MEMBERS', label: 'สมาชิกทั้งหมด' },
];

const key = () => crypto.randomUUID();
const newOption = (label = ''): OptionState => ({ key: key(), label, imagePath: null, imageUrl: null });
const newQuestion = (type: SurveyQuestionType = 'SINGLE'): QuestionState => ({
  key: key(),
  type,
  title: '',
  description: '',
  imagePath: null,
  imageUrl: null,
  required: true,
  minSelect: '',
  maxSelect: '',
  options: type === 'SINGLE' || type === 'MULTI' ? [newOption(), newOption()] : [],
});

/** ISO → value for <input type="datetime-local"> in the browser's timezone. */
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function fromSurvey(s: AdminSurveyDto): QuestionState[] {
  return s.questions.map((q) => ({
    key: key(),
    type: q.type,
    title: q.title,
    description: q.description ?? '',
    imagePath: q.imagePath,
    imageUrl: q.imageUrl,
    required: q.required,
    minSelect: q.minSelect ?? '',
    maxSelect: q.maxSelect ?? '',
    options: q.options.map((o) => ({ key: key(), label: o.label, imagePath: o.imagePath, imageUrl: o.imageUrl })),
  }));
}

export function SurveyBuilder({ eventId, initial }: { eventId: string; initial?: AdminSurveyDto }) {
  const router = useRouter();
  const save = useSaveSurvey(eventId, initial?.id);
  const locked = !!initial && !initial.editable; // answers exist: only settings may change
  const audienceLocked = !!initial && initial.status !== 'DRAFT';

  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [audience, setAudience] = useState<SurveyAudience>(initial?.audience ?? 'ATTENDEES');
  const [selected, setSelected] = useState<string[]>(initial?.selectedMemberIds ?? []);
  const [anonymous, setAnonymous] = useState(initial?.anonymous ?? false);
  const [showResults, setShowResults] = useState(initial?.showResults ?? false);
  const [closesAt, setClosesAt] = useState(toLocalInput(initial?.closesAt ?? null));
  const [questions, setQuestions] = useState<QuestionState[]>(initial ? fromSurvey(initial) : [newQuestion()]);

  function updateQ(i: number, patch: Partial<QuestionState>) {
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }
  function move(i: number, d: -1 | 1) {
    setQuestions((qs) => {
      const next = [...qs];
      const [q] = next.splice(i, 1);
      next.splice(i + d, 0, q!);
      return next;
    });
  }

  async function handleSave() {
    const input: SurveyInput = {
      title,
      description: description || null,
      audience,
      selectedMemberIds: audience === 'SELECTED' ? selected : [],
      anonymous,
      showResults,
      closesAt: closesAt ? new Date(closesAt).toISOString() : null,
      questions: questions.map((q) => {
        const choice = q.type === 'SINGLE' || q.type === 'MULTI';
        return {
          type: q.type,
          title: q.title,
          description: q.description || null,
          imagePath: q.imagePath,
          required: q.required,
          minSelect: q.type === 'MULTI' && q.minSelect !== '' ? q.minSelect : null,
          maxSelect: q.type === 'MULTI' && q.maxSelect !== '' ? q.maxSelect : null,
          options: choice ? q.options.map((o) => ({ label: o.label, imagePath: o.imagePath })) : [],
        };
      }),
    };
    const parsed = surveyInputSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const qi = issue.path[0] === 'questions' ? Number(issue.path[1]) : null;
      toast.error(qi !== null && !Number.isNaN(qi) ? `คำถามข้อ ${qi + 1}: ${issue.message}` : issue.message);
      return;
    }
    try {
      const s = await save.mutateAsync(input);
      toast.success(initial ? 'บันทึกแล้ว' : 'สร้างแบบสอบถามแล้ว');
      router.push(`/surveys/${s.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  }

  return (
    <div className="space-y-4">
      {locked && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          มีคนตอบแล้ว แก้คำถามหรือตัวเลือกไม่ได้ เพื่อไม่ให้ผลเพี้ยน แต่ยังแก้ชื่อ คำอธิบาย วันปิดรับ และการแสดงผลได้
        </p>
      )}

      <Card className="space-y-3 p-4">
        <div className="space-y-1.5">
          <Label>ชื่อแบบสอบถาม</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="รอบหน้าไปไหนดี?" maxLength={200} />
        </div>
        <div className="space-y-1.5">
          <Label>คำอธิบาย (ไม่ใส่ก็ได้)</Label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={1000}
            className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <Label>ส่งถึงใคร</Label>
        <div className="flex flex-wrap gap-2">
          {AUDIENCE.map((a) => (
            <button
              key={a.value}
              type="button"
              disabled={audienceLocked}
              onClick={() => setAudience(a.value)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm transition',
                audience === a.value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:border-primary/40',
                audienceLocked && 'cursor-not-allowed opacity-60',
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
        {audienceLocked && <p className="text-xs text-muted-foreground">ส่งไปแล้ว เปลี่ยนคนที่ถามไม่ได้</p>}
        {audience === 'SELECTED' && !audienceLocked && (
          <MemberPicker eventId={eventId} selected={selected} onChange={setSelected} />
        )}
        <p className="text-xs text-muted-foreground">แขกที่ไม่มี LINE จะไม่ถูกถาม · รายชื่อจะล็อกตอนกดส่ง</p>

        <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={anonymous} onChange={() => setAnonymous((v) => !v)} disabled={locked && initial?.anonymous} />
            <span>
              ไม่ระบุตัวตน
              <span className="block text-xs text-muted-foreground">admin เห็นแค่ผลรวม แต่ยังรู้ว่าใครยังไม่ตอบ</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={showResults} onChange={() => setShowResults((v) => !v)} />
            <span>
              ให้สมาชิกเห็นผลรวมหลังตอบ
              <span className="block text-xs text-muted-foreground">ไม่เห็นชื่อว่าใครตอบอะไร</span>
            </span>
          </label>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-sm">ปิดรับอัตโนมัติ (ไม่ใส่ก็ได้)</Label>
            <Input type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className="sm:w-64" />
          </div>
        </div>
      </Card>

      {questions.map((q, i) => (
        <QuestionEditor
          key={q.key}
          index={i}
          q={q}
          locked={locked}
          first={i === 0}
          last={i === questions.length - 1}
          onChange={(p) => updateQ(i, p)}
          onMove={(d) => move(i, d)}
          onDuplicate={() =>
            setQuestions((qs) => [
              ...qs.slice(0, i + 1),
              { ...q, key: key(), options: q.options.map((o) => ({ ...o, key: key() })) },
              ...qs.slice(i + 1),
            ])
          }
          onRemove={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
          canRemove={questions.length > 1}
        />
      ))}

      {!locked && (
        <Button variant="outline" className="w-full" onClick={() => setQuestions((qs) => [...qs, newQuestion()])}>
          <Plus className="mr-1.5 h-4 w-4" /> เพิ่มคำถาม
        </Button>
      )}

      <div className="flex justify-end gap-2 pb-8">
        <Button variant="outline" onClick={() => router.back()}>
          ยกเลิก
        </Button>
        <Button onClick={handleSave} disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก…' : 'บันทึก'}
        </Button>
      </div>
    </div>
  );
}

function QuestionEditor({
  index,
  q,
  locked,
  first,
  last,
  canRemove,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: {
  index: number;
  q: QuestionState;
  locked: boolean;
  first: boolean;
  last: boolean;
  canRemove: boolean;
  onChange: (p: Partial<QuestionState>) => void;
  onMove: (d: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const choice = q.type === 'SINGLE' || q.type === 'MULTI';
  const [showDesc, setShowDesc] = useState(!!q.description);

  function setType(type: SurveyQuestionType) {
    const nowChoice = type === 'SINGLE' || type === 'MULTI';
    onChange({
      type,
      options: nowChoice ? (q.options.length >= 2 ? q.options : [newOption(), newOption()]) : [],
      minSelect: '',
      maxSelect: '',
    });
  }
  function setOption(j: number, patch: Partial<OptionState>) {
    onChange({ options: q.options.map((o, k) => (k === j ? { ...o, ...patch } : o)) });
  }

  return (
    <Card className={cn('space-y-3 p-4', locked && 'bg-stone-50')}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="text-sm font-semibold text-muted-foreground">{index + 1}</span>
        <Input
          value={q.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="คำถาม"
          maxLength={300}
          disabled={locked}
          className="flex-1"
        />
        <Select value={q.type} onValueChange={(v) => setType(v as SurveyQuestionType)} disabled={locked}>
          <SelectTrigger className="sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(TYPE_LABEL) as SurveyQuestionType[]).map((t) => (
              <SelectItem key={t} value={t}>
                {TYPE_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {showDesc ? (
        <textarea
          value={q.description}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="คำอธิบายเพิ่มเติม"
          rows={2}
          maxLength={1000}
          disabled={locked}
          className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      ) : (
        !locked && (
          <button type="button" className="text-xs text-primary" onClick={() => setShowDesc(true)}>
            + เพิ่มคำอธิบาย
          </button>
        )
      )}

      <ImageSlot
        url={q.imageUrl}
        disabled={locked}
        label="เพิ่มรูปประกอบคำถาม"
        className="h-28 w-full sm:w-72"
        onChange={(img) => onChange({ imagePath: img?.path ?? null, imageUrl: img?.url ?? null })}
      />

      {choice && (
        <div className="space-y-2">
          {q.options.map((o, j) => (
            <div key={o.key} className="flex items-center gap-2">
              <ImageSlot
                url={o.imageUrl}
                disabled={locked}
                className="h-11 w-11 shrink-0"
                compact
                onChange={(img) => setOption(j, { imagePath: img?.path ?? null, imageUrl: img?.url ?? null })}
              />
              <Input
                value={o.label}
                onChange={(e) => setOption(j, { label: e.target.value })}
                placeholder={`ตัวเลือก ${j + 1}`}
                maxLength={200}
                disabled={locked}
              />
              {!locked && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="ลบตัวเลือก"
                  disabled={q.options.length <= 2}
                  onClick={() => onChange({ options: q.options.filter((_, k) => k !== j) })}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
          {!locked && q.options.length < 20 && (
            <button type="button" className="text-sm text-primary" onClick={() => onChange({ options: [...q.options, newOption()] })}>
              + เพิ่มตัวเลือก
            </button>
          )}
          {q.type === 'MULTI' && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">เลือกได้</span>
              <Input
                type="number"
                min={0}
                value={q.minSelect}
                placeholder="ต่ำสุด"
                disabled={locked}
                onChange={(e) => onChange({ minSelect: e.target.value === '' ? '' : Number(e.target.value) })}
                className="h-9 w-20"
              />
              <span className="text-muted-foreground">ถึง</span>
              <Input
                type="number"
                min={1}
                value={q.maxSelect}
                placeholder="สูงสุด"
                disabled={locked}
                onChange={(e) => onChange({ maxSelect: e.target.value === '' ? '' : Number(e.target.value) })}
                className="h-9 w-20"
              />
              <span className="text-muted-foreground">ข้อ (เว้นว่าง = ไม่จำกัด)</span>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={q.required} onChange={() => onChange({ required: !q.required })} disabled={locked} />
          ต้องตอบ
        </label>
        {!locked && (
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" aria-label="เลื่อนขึ้น" disabled={first} onClick={() => onMove(-1)}>
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="เลื่อนลง" disabled={last} onClick={() => onMove(1)}>
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="ทำสำเนา" onClick={onDuplicate}>
              <Copy className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="ลบคำถาม" disabled={!canRemove} onClick={onRemove}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Click to upload (shrunk to 1600px first); shows the picture with a remove button. */
function ImageSlot({
  url,
  label,
  className,
  compact,
  disabled,
  onChange,
}: {
  url: string | null;
  label?: string;
  className?: string;
  compact?: boolean;
  disabled?: boolean;
  onChange: (img: { path: string; url: string | null } | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadSurveyImage(await compressImage(file, 1600, 0.85)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  if (url) {
    return (
      <div className={cn('relative overflow-hidden rounded-lg border bg-muted', className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className="h-full w-full object-cover" />
        {!disabled && (
          <button
            type="button"
            aria-label="ลบรูป"
            onClick={() => onChange(null)}
            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  }
  if (disabled) return compact ? <div className={cn('rounded-lg border bg-muted/40', className)} /> : null;
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={label ?? 'เพิ่มรูป'}
        className={cn(
          'flex items-center justify-center gap-1.5 rounded-lg border border-dashed text-xs text-muted-foreground hover:border-primary/50 hover:text-primary',
          className,
        )}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
        {!compact && label}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </>
  );
}

function MemberPicker({
  eventId,
  selected,
  onChange,
}: {
  eventId: string;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const members = useMemberOptions();
  const attendees = useEventAttendees(eventId);
  const [search, setSearch] = useState('');
  const attending = useMemo(() => new Set((attendees.data ?? []).map((a) => a.memberId)), [attendees.data]);
  const set = new Set(selected);
  const list = (members.data ?? [])
    .filter((m) => !search || `${m.customName} ${m.displayName}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => Number(attending.has(b.id)) - Number(attending.has(a.id)) || a.customName.localeCompare(b.customName, 'th'));

  function toggle(id: string) {
    onChange(set.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ" className="h-9 flex-1" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange([...new Set([...selected, ...(members.data ?? []).filter((m) => attending.has(m.id)).map((m) => m.id)])])}
        >
          เลือกผู้เข้าร่วมทั้งหมด
        </Button>
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            ล้าง
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">เลือกแล้ว {selected.length} คน</p>
      <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
        {members.isLoading ? (
          <li className="p-3 text-sm text-muted-foreground">กำลังโหลด…</li>
        ) : (
          list.map((m) => (
            <li key={m.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-amber-50">
                <Checkbox checked={set.has(m.id)} onChange={() => toggle(m.id)} />
                <span className="min-w-0 flex-1 truncate">{m.customName}</span>
                {attending.has(m.id) && <span className="text-[11px] text-emerald-700">มางานนี้</span>}
              </label>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
