import React from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import type { ImportSummary } from '../lib/importResult';

/**
 * ผลการนำเข้าที่ค้างอยู่บนจอจนกว่าจะกดปิด
 *
 * toast หายไปเองใน 3 วินาที ซึ่งพอดีกับจังหวะที่คนกำลังมองที่อื่น ผลที่สำคัญที่สุด
 * (ไม่มีห้องไหนถูกแก้เลย) จึงเป็นผลที่พลาดง่ายที่สุด
 */
export const ImportResultBox: React.FC<{ result: ImportSummary; onDismiss: () => void }> = ({ result, onDismiss }) => {
  const tone = {
    ok: { box: 'border-emerald-300 bg-emerald-50/70', text: 'text-emerald-900', icon: <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" /> },
    warn: { box: 'border-amber-300 bg-amber-50/70', text: 'text-amber-900', icon: <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" /> },
    error: { box: 'border-rose-300 bg-rose-50/70', text: 'text-rose-900', icon: <XCircle size={18} className="text-rose-600 shrink-0 mt-0.5" /> },
  }[result.severity];

  return (
    <div className={cn('rounded-2xl border p-4 flex items-start gap-3', tone.box)}>
      {tone.icon}
      <div className="min-w-0 flex-1">
        <div className={cn('text-sm font-black', tone.text)}>{result.headline}</div>
        {result.hint && <p className="text-[11px] text-slate-600 mt-1">{result.hint}</p>}
      </div>
      <button onClick={onDismiss} aria-label="ปิด" className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-900">
        <X size={14} />
      </button>
    </div>
  );
};
