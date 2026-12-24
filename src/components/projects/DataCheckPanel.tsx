import React from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import type { ProjectCheckResult } from '../../services/projects';
import { btnGhost } from './ui';
import { cn } from '../../lib/utils';
import { useT } from '../../i18n';

/**
 * ตรวจข้อมูลโครงการ — เทียบของที่อยู่ในระบบจริงกับแผ่น ROOM LAYOUT PLAN
 *
 * เดิมตรวจได้จากสคริปต์ใน Cloud Shell เท่านั้น ซึ่งมีคนเดียวที่รันเป็น
 * คนที่แก้ข้อมูลจึงไม่มีทางรู้ว่าสิ่งที่เพิ่งทำไปได้ผลจริงไหม
 * หน้านี้เรียกปลายทางเดียวกับที่สคริปต์เรียก ผลจึงตรงกันเสมอ
 */
export const DataCheckPanel: React.FC<{
  result: ProjectCheckResult | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}> = ({ result, loading, error, onRefresh }) => {
  const { bi } = useT();
  return (
  <div className="space-y-3">
    <div className="flex items-center gap-2 flex-wrap">
      <p className="text-xs text-slate-500">
        {bi('อ่านห้องและแบบห้องกลับมาจากระบบจริง แล้วเทียบกับแผ่น ROOM LAYOUT PLAN — ไม่เขียนอะไรทั้งนั้น', 'Reads the rooms and room types back from the live system and compares them with the ROOM LAYOUT PLAN sheets — writes nothing')}
      </p>
      <button onClick={onRefresh} disabled={loading} className={cn(btnGhost, 'ml-auto shrink-0')}>
        <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} /> {loading ? bi('กำลังตรวจ…', 'Checking…') : bi('ตรวจอีกครั้ง', 'Check again')}
      </button>
    </div>

    {error && (
      <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>
    )}

    {result && (
      <>
        <div
          className={cn(
            'rounded-2xl border p-4 flex items-start gap-3',
            result.problems ? 'border-amber-300 bg-amber-50/70' : 'border-emerald-300 bg-emerald-50/70',
          )}
        >
          {result.problems ? <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" /> : <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />}
          <div className="min-w-0">
            <div className={cn('text-sm font-black', result.problems ? 'text-amber-900' : 'text-emerald-900')}>
              {result.problems ? bi(`ยังไม่ผ่าน ${result.problems} ข้อ จาก ${result.checks.length} ข้อ`, `${result.problems} of ${result.checks.length} checks failed`) : bi(`ผ่านครบทั้ง ${result.checks.length} ข้อ`, `All ${result.checks.length} checks passed`)}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {bi(`ห้อง ${result.counted.rooms.toLocaleString()} ห้อง · แบบห้อง ${result.counted.types} แบบ`, `${result.counted.rooms.toLocaleString()} rooms · ${result.counted.types} room types`)}
              {result.counted.planTypes ? bi(` · แผ่นอ้างอิง ${result.counted.planTypes} แบบ`, ` · ${result.counted.planTypes} reference plan types`) : bi(' · โครงการนี้ยังไม่มีแผ่นอ้างอิงในระบบ', ' · no reference plan in the system for this project')}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {result.checks.map((c) => (
            <div key={c.key} className="p-3.5 flex items-start gap-3">
              {c.ok ? <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" /> : <XCircle size={16} className="text-rose-500 shrink-0 mt-0.5" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs font-black text-slate-900">{c.name}</span>
                  <span className="text-[11px] text-slate-500">{c.detail}</span>
                </div>
                {!c.ok && c.items.length > 0 && (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {c.items.map((it) => (
                      <li key={it} className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-800 tabular-nums">
                        {it}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>

        {result.problemRooms.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-white p-4">
            <div className="text-xs font-black text-amber-900 uppercase tracking-wide">
              {bi(`ห้องที่ข้อมูลขัดกัน ${result.problemRooms.length} ห้อง`, `${result.problemRooms.length} rooms with conflicting data`)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">{bi('กดคัดลอกเลขห้องไปค้นในหน้า Units ได้', 'Copy a room number to search for it on the Units page')}</p>
            <div className="mt-2.5 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {result.problemRooms.map((r, i) => (
                <div key={`${r.room}-${i}`} className="py-1.5 flex items-baseline gap-2">
                  <span className="text-xs font-black text-slate-900 tabular-nums shrink-0 w-20">{r.room}</span>
                  <span className="text-[11px] text-slate-600">{r.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </>
    )}

    {!result && !error && !loading && <div className="text-sm text-slate-500">{bi('ยังไม่ได้ตรวจ', 'Not checked yet')}</div>}
  </div>
  );
};
