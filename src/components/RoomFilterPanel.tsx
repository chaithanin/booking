import React, { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useT } from '../i18n';
import { cn } from '../lib/utils';
import {
  BED_OPTIONS, EMPTY_FILTERS, PRICE_PRESETS, countActiveFilters, millionsLabel, type QuotaGroup, type RoomFilters, type SmartQuery,
} from '../lib/roomFilters';

const STATUS_OPTIONS: { value: string; th: string; en: string }[] = [
  { value: 'All', th: 'ทั้งหมด', en: 'All' },
  { value: 'Available', th: 'ว่าง', en: 'Available' },
  { value: 'Reserved', th: 'จอง', en: 'Reserved' },
  { value: 'Pending', th: 'รอยืนยัน', en: 'Pending' },
  { value: 'Sold', th: 'ขายแล้ว', en: 'Sold' },
];

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={cn(
      'h-9 px-3 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#c9a84c]',
      active ? 'bg-slate-900 border-slate-900 text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400',
    )}
  >
    {children}
  </button>
);

const Field: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <fieldset className="border-0 p-0 m-0">
    <legend className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">{title}</legend>
    {children}
  </fieldset>
);

/** ช่องกรอกตัวเลข (ล้านบาท / ตร.ม.) — เก็บข้อความที่พิมพ์ไว้เอง เพื่อพิมพ์ "2." ค้างไว้ได้ */
const NumberBox: React.FC<{ id: string; label: string; value: number | undefined; scale: number; step: string; onChange: (v: number | undefined) => void }> = ({ id, label, value, scale, step, onChange }) => {
  const external = value === undefined ? '' : String(Number((value / scale).toFixed(3)));
  const [text, setText] = useState(external);
  // ค่าเปลี่ยนจากข้างนอก (กดช่วงราคาสำเร็จรูป / ล้างทั้งหมด) แต่ไม่ตรงกับที่พิมพ์อยู่ → ตามค่าข้างนอก
  useEffect(() => {
    const typed = text.trim() === '' ? undefined : parseFloat(text);
    const typedBase = typed === undefined || !Number.isFinite(typed) ? undefined : Math.round(typed * scale);
    if (typedBase !== value) setText(external);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <label htmlFor={id} className="flex-1 min-w-0">
      <span className="block text-[10px] font-bold text-slate-400 mb-1">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseFloat(e.target.value);
          onChange(e.target.value.trim() === '' || !Number.isFinite(n) || n < 0 ? undefined : Math.round(n * scale));
        }}
        className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 tabular-nums outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c]"
      />
    </label>
  );
};

export interface ProjectOption { key: string; label: string }

/**
 * ปุ่ม "Filters" + แผงตัวกรอง (แผ่นล่างบนมือถือ / กล่องมุมขวาบนจอใหญ่)
 * ใช้ตัวเดียวกันทั้งมือถือและเดสก์ท็อป — เดิมตัวกรองราคา/ชนิด/โควตาอยู่ในแถบที่ซ่อนบนมือถือ
 */
export const RoomFilterButton: React.FC<{
  filters: RoomFilters;
  onChange: (f: RoomFilters) => void;
  status: string;
  onStatusChange: (s: string) => void;
  projects: ProjectOption[];
  projectKey: string;
  onProjectChange: (key: string) => void;
  resultCount: number;
  className?: string;
}> = ({ filters, onChange, status, onStatusChange, projects, projectKey, onProjectChange, resultCount, className }) => {
  const { bi } = useT();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const activeCount = countActiveFilters(filters) + (status !== 'All' ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const set = (patch: Partial<RoomFilters>) => onChange({ ...filters, ...patch });
  const toggleBed = (v: number) => set({ beds: filters.beds.includes(v) ? filters.beds.filter((x) => x !== v) : [...filters.beds, v].sort() });
  const presetActive = (p: (typeof PRICE_PRESETS)[number]) => filters.priceMin === p.min && filters.priceMax === p.max;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="room-filter-button"
        className={cn(
          'relative shrink-0 flex items-center gap-1.5 h-10 sm:h-9 px-3 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#c9a84c]',
          activeCount ? 'bg-slate-900 border-slate-900 text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400',
          className,
        )}
      >
        <SlidersHorizontal size={14} />
        <span>{bi('ตัวกรอง', 'Filters')}</span>
        {activeCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#c9a84c] text-black text-[10px] font-black leading-[18px] text-center tabular-nums">{activeCount}</span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-[120] bg-black/40 print:hidden" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={bi('ตัวกรองห้อง', 'Room filters')}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-0 inset-x-0 sm:inset-x-auto sm:bottom-auto sm:top-16 sm:right-6 sm:w-[400px] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h2 className="text-base font-display font-black uppercase tracking-tight text-slate-900">{bi('ตัวกรองห้อง', 'Room filters')}</h2>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label={bi('ปิด', 'Close')} className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-[#c9a84c]">
                <X size={18} />
              </button>
            </div>

            <div className="overflow-y-auto px-4 pb-3 flex flex-col gap-5">
              {projects.length > 1 && (
                <Field title={bi('โครงการ', 'Project')}>
                  <select
                    value={projectKey}
                    onChange={(e) => onProjectChange(e.target.value)}
                    aria-label={bi('โครงการ', 'Project')}
                    className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c]"
                  >
                    <option value="ALL">{bi('ทุกโครงการ', 'All projects')}</option>
                    {projects.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select>
                </Field>
              )}

              <Field title={bi('ชนิดห้อง', 'Room type')}>
                <div className="flex flex-wrap gap-2">
                  {BED_OPTIONS.map((o) => (
                    <Chip key={o.value} active={filters.beds.includes(o.value)} onClick={() => toggleBed(o.value)}>{o.label}</Chip>
                  ))}
                </div>
              </Field>

              <Field title={bi('ราคา (ล้านบาท)', 'Price (million baht)')}>
                <div className="flex items-end gap-2 mb-2">
                  <NumberBox id="rf-price-min" label={bi('ต่ำสุด', 'Min')} value={filters.priceMin} scale={1_000_000} step="0.1" onChange={(v) => set({ priceMin: v })} />
                  <span className="pb-2.5 text-slate-300">–</span>
                  <NumberBox id="rf-price-max" label={bi('สูงสุด', 'Max')} value={filters.priceMax} scale={1_000_000} step="0.1" onChange={(v) => set({ priceMax: v })} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRICE_PRESETS.map((p) => (
                    <Chip key={p.key} active={presetActive(p)} onClick={() => (presetActive(p) ? set({ priceMin: undefined, priceMax: undefined }) : set({ priceMin: p.min, priceMax: p.max }))}>
                      {p.min === undefined ? `≤ ${millionsLabel(p.max!)}` : p.max === undefined ? `${millionsLabel(p.min)}+` : `${millionsLabel(p.min)} – ${millionsLabel(p.max)}`}
                    </Chip>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] text-slate-400">{bi('ห้องที่ไม่ว่างไม่มีราคาแสดง จึงไม่อยู่ในผลการกรองราคา', 'Rooms that are not available show no price, so they are left out when filtering by price')}</p>
              </Field>

              <Field title={bi('โควตา', 'Quota')}>
                <div className="flex gap-2">
                  {(['All', 'Thai', 'Foreign'] as QuotaGroup[]).map((q) => (
                    <Chip key={q} active={filters.quota === q} onClick={() => set({ quota: q })}>
                      {q === 'All' ? bi('ทั้งหมด', 'All') : q === 'Thai' ? bi('ไทย (TC/TQ)', 'Thai (TC/TQ)') : bi('ต่างชาติ (FQ)', 'Foreign (FQ)')}
                    </Chip>
                  ))}
                </div>
              </Field>

              <Field title={bi('สถานะ', 'Status')}>
                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.map((s) => (
                    <Chip key={s.value} active={status === s.value} onClick={() => onStatusChange(s.value)}>{bi(s.th, s.en)}</Chip>
                  ))}
                </div>
              </Field>

              <Field title={bi('ขนาด (ตร.ม.)', 'Size (sqm)')}>
                <div className="flex items-end gap-2">
                  <NumberBox id="rf-area-min" label={bi('ต่ำสุด', 'Min')} value={filters.areaMin} scale={1} step="1" onChange={(v) => set({ areaMin: v })} />
                  <span className="pb-2.5 text-slate-300">–</span>
                  <NumberBox id="rf-area-max" label={bi('สูงสุด', 'Max')} value={filters.areaMax} scale={1} step="1" onChange={(v) => set({ areaMax: v })} />
                </div>
              </Field>
            </div>

            <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => { onChange(EMPTY_FILTERS); onStatusChange('All'); }}
                disabled={activeCount === 0}
                className="h-11 px-4 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 disabled:opacity-40"
              >
                {bi('ล้างทั้งหมด', 'Clear all')}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex-1 h-11 rounded-xl bg-[#c9a84c] text-black text-sm font-black hover:brightness-95 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                {bi(`ดู ${resultCount.toLocaleString()} ห้อง`, `Show ${resultCount.toLocaleString()} rooms`)}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/** แถบสรุปตัวกรองที่เปิดอยู่ (กด × เพื่อเอาออกทีละอัน) + จำนวนห้องที่เจอ */
export const RoomFilterSummary: React.FC<{
  filters: RoomFilters;
  onChange: (f: RoomFilters) => void;
  status: string;
  onStatusChange: (s: string) => void;
  smart: SmartQuery['understood'];
  resultCount: number;
  onClearAll: () => void;
}> = ({ filters, onChange, status, onStatusChange, smart, resultCount, onClearAll }) => {
  const { bi } = useT();
  const items: { key: string; label: string; remove?: () => void }[] = [];
  if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
    const lo = filters.priceMin !== undefined ? millionsLabel(filters.priceMin) : '';
    const hi = filters.priceMax !== undefined ? millionsLabel(filters.priceMax) : '';
    items.push({ key: 'price', label: lo && hi ? `฿ ${lo} – ${hi}` : hi ? `฿ ≤ ${hi}` : `฿ ≥ ${lo}`, remove: () => onChange({ ...filters, priceMin: undefined, priceMax: undefined }) });
  }
  if (filters.beds.length) items.push({ key: 'beds', label: BED_OPTIONS.filter((o) => filters.beds.includes(o.value)).map((o) => o.label).join(' / '), remove: () => onChange({ ...filters, beds: [] }) });
  if (filters.quota !== 'All') items.push({ key: 'quota', label: filters.quota === 'Thai' ? bi('ไทย', 'Thai') : bi('ต่างชาติ', 'Foreign'), remove: () => onChange({ ...filters, quota: 'All' }) });
  if (filters.areaMin !== undefined || filters.areaMax !== undefined) {
    const lo = filters.areaMin ?? '';
    const hi = filters.areaMax ?? '';
    items.push({ key: 'area', label: lo !== '' && hi !== '' ? `${lo}–${hi} sqm` : hi !== '' ? `≤ ${hi} sqm` : `≥ ${lo} sqm`, remove: () => onChange({ ...filters, areaMin: undefined, areaMax: undefined }) });
  }
  if (status !== 'All') items.push({ key: 'status', label: bi(STATUS_OPTIONS.find((s) => s.value === status)?.th ?? status, STATUS_OPTIONS.find((s) => s.value === status)?.en ?? status), remove: () => onStatusChange('All') });
  if (items.length === 0 && smart.length === 0) return null;

  return (
    <div data-testid="room-filter-summary" className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-white border-b border-slate-200 overflow-x-auto scrollbar-none print:hidden" role="status" aria-live="polite">
      <span className="shrink-0 text-[11px] font-black text-slate-500 tabular-nums">{bi(`${resultCount.toLocaleString()} ห้อง`, `${resultCount.toLocaleString()} rooms`)}</span>
      {items.map((it) => (
        <span key={it.key} className="shrink-0 inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-slate-900 text-white text-[11px] font-bold">
          {it.label}
          <button type="button" onClick={it.remove} aria-label={bi(`เอา ${it.label} ออก`, `Remove ${it.label}`)} className="p-1 rounded-full hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-[#c9a84c]">
            <X size={11} />
          </button>
        </span>
      ))}
      {smart.map((u) => (
        <span key={`s-${u.kind}`} title={bi('จากคำที่พิมพ์ในช่องค้นหา', 'From your search text')} className="shrink-0 inline-flex items-center h-7 px-2.5 rounded-full border border-[#c9a84c] bg-amber-50 text-amber-900 text-[11px] font-bold">
          {u.kind === 'price' ? '฿ ' : ''}{u.label}
        </span>
      ))}
      <button type="button" onClick={onClearAll} className="shrink-0 ml-auto text-[11px] font-bold text-slate-500 underline underline-offset-4 hover:text-slate-900">
        {bi('ล้างทั้งหมด', 'Clear all')}
      </button>
    </div>
  );
};
