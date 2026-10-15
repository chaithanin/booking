import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ApiError } from '../../lib/apiClient';

/** ชิ้นส่วน UI ร่วมของ Project Management */

export const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border transition disabled:opacity-50 disabled:cursor-not-allowed';
export const btnPrimary = cn(btn, 'bg-[#c9a84c] text-black border-[#c9a84c] hover:bg-[#b8963e]');
export const btnDark = cn(btn, 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800');
export const btnGhost = cn(btn, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900');
export const btnDanger = cn(btn, 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700');
export const inputCls = 'w-full border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c] bg-white disabled:bg-slate-50 disabled:text-slate-500';

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e));

export const Field: React.FC<{ label: React.ReactNode; hint?: string; required?: boolean; className?: string; children: React.ReactNode }> = ({ label, hint, required, className, children }) => (
  <label className={cn('block', className)}>
    <span className="block text-[11px] font-black uppercase tracking-wide text-slate-500 mb-1">{label}{required && <span className="text-rose-500"> *</span>}</span>
    {children}
    {hint && <span className="block text-[10px] text-slate-400 mt-1">{hint}</span>}
  </label>
);

export const Modal: React.FC<{ title: React.ReactNode; onClose: () => void; children: React.ReactNode; width?: string; footer?: React.ReactNode }> = ({ title, onClose, children, width = 'max-w-2xl', footer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1200] bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6" onClick={onClose}>
      <div className={cn('bg-white rounded-2xl shadow-2xl w-full flex flex-col max-h-[92vh]', width)} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-display font-black text-lg text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={16} /></button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50 rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
};

export const Toast: React.FC<{ toast: { kind: 'ok' | 'err'; text: string } | null }> = ({ toast }) => toast ? (
  <div className={cn('fixed bottom-4 right-4 z-[1300] px-4 py-3 rounded-xl shadow-2xl text-sm font-bold text-white max-w-sm', toast.kind === 'ok' ? 'bg-emerald-600' : 'bg-rose-600')} role="status">{toast.text}</div>
) : null;

export function useToast() {
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const show = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), kind === 'ok' ? 3500 : 6000);
  }, []);
  // callback คงที่ระหว่าง render — component ที่ใส่ err/ok ใน dependency ของ useCallback/useEffect จะไม่โหลดซ้ำวนลูป
  const ok = useCallback((t: string) => show('ok', t), [show]);
  const err = useCallback((e: unknown) => show('err', errorMessage(e)), [show]);
  return { toast, ok, err };
}

export const StatusPill: React.FC<{ active: boolean; small?: boolean }> = ({ active, small }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full font-black uppercase tracking-wide', small ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[10px]', active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200')}>
    <span className={cn('w-1.5 h-1.5 rounded-full', active ? 'bg-emerald-500' : 'bg-slate-400')} />{active ? 'Active' : 'Inactive'}
  </span>
);

/** ช่องอัปโหลดไฟล์แบบลาก-วาง แสดงตัวอย่าง */
/**
 * ช่องเลือกไฟล์แบบลากวาง
 *
 * `onFile` เป็น async ได้ และ **ต้องจับ error ให้ด้วย** — ของเดิมผู้เรียกส่ง async มาเฉยๆ
 * พอเตรียมไฟล์ไม่สำเร็จ (ไฟล์ใหญ่เกิน / ชนิดไม่รองรับ / PDF พัง) จะกลายเป็น unhandled rejection
 * หน้าจอเงียบสนิท ผู้ใช้เห็นแค่ "กดแล้วไม่มีอะไรเกิดขึ้น" ตอนนี้โชว์ข้อความใต้ช่องแทน
 */
export const FileDrop: React.FC<{ accept: string; label: string; hint?: string; preview?: string; onFile: (file: File) => void | Promise<void>; busy?: boolean; onClear?: () => void; previewClass?: string }> = ({ accept, label, hint, preview, onFile, busy, onClear, previewClass }) => {
  const [drag, setDrag] = useState(false);
  const [failed, setFailed] = useState('');
  const [working, setWorking] = useState(false);
  const id = React.useId();
  const pick = async (f: File) => {
    setFailed('');
    setWorking(true);
    try { await onFile(f); } catch (e) { setFailed(e instanceof Error ? e.message : 'ใช้ไฟล์นี้ไม่ได้'); } finally { setWorking(false); }
  };
  return (
    <div>
      <div
        className={cn('relative rounded-xl border-2 border-dashed p-3 text-center transition', drag ? 'border-[#c9a84c] bg-amber-50' : 'border-slate-300 bg-slate-50 hover:border-slate-400')}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) pick(f); }}
      >
        {preview ? (
          <div className="flex items-center gap-3">
            {preview.startsWith('data:application/pdf') || /\.pdf($|\?)/i.test(preview)
              ? <div className="w-16 h-16 rounded-lg bg-white border flex items-center justify-center text-[10px] font-black text-rose-600">PDF</div>
              : <img src={preview} alt="" className={cn('w-16 h-16 object-contain rounded-lg bg-white border', previewClass)} />}
            <div className="text-left text-xs flex-1 min-w-0">
              <div className="font-bold text-slate-700 truncate">{label}</div>
              <div className="text-slate-400">{hint}</div>
            </div>
            {onClear && <button type="button" onClick={onClear} className="text-[11px] font-bold text-rose-600 hover:underline">Remove</button>}
          </div>
        ) : (
          <label htmlFor={id} className="cursor-pointer block py-3">
            <div className="text-xs font-black text-slate-700">{busy || working ? 'Processing…' : label}</div>
            {hint && <div className="text-[10px] text-slate-400 mt-1">{hint}</div>}
          </label>
        )}
        <input id={id} type="file" accept={accept} className="hidden" disabled={busy || working} onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} />
        {preview && <label htmlFor={id} className="absolute inset-0 cursor-pointer" aria-label="Replace file" />}
      </div>
      {failed && <p className="mt-1 text-[11px] font-bold text-rose-600">{failed}</p>}
    </div>
  );
};

export const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }> = ({ label, value, sub, tone }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4">
    <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</div>
    <div className={cn('text-2xl font-black font-display mt-1 leading-none', tone)}>{value}</div>
    {sub && <div className="text-[11px] text-slate-500 mt-1">{sub}</div>}
  </div>
);

export const CountRow: React.FC<{ units: { available: number; holding: number; reserved: number; booked: number; sold: number } ; compact?: boolean }> = ({ units, compact }) => (
  <div className={cn('grid gap-1', compact ? 'grid-cols-4 text-[10px]' : 'grid-cols-4 sm:grid-cols-5 text-xs')}>
    {[['Available', units.available, 'text-emerald-600'], ['Holding', units.holding, 'text-amber-600'], ['Reserved', units.reserved + units.booked, 'text-orange-600'], ['Sold', units.sold, 'text-rose-600']].map(([l, v, c]) => (
      <div key={String(l)} className="rounded-lg bg-slate-50 border border-slate-100 px-2 py-1 text-center">
        <div className={cn('font-black font-display', compact ? 'text-sm' : 'text-lg', c as string)}>{v as number}</div>
        <div className="text-[9px] uppercase font-bold text-slate-400 tracking-wide">{l as string}</div>
      </div>
    ))}
  </div>
);
