import React from 'react';
import { Check, ImageOff, Images, Loader2, RotateCcw, X } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { cn } from '../lib/utils';

/**
 * เลือกรูป Room Type ของห้องเองในหน้า Edit Room
 *
 * ค่าว่าง = ให้ระบบเลือกอัตโนมัติตามกติกาใน lib/roomImages.ts (พฤติกรรมเดิม)
 * มีค่า   = ใช้รูปนั้น ชนะกติกาอัตโนมัติ
 * จึงโชว์รูปที่ระบบจะเลือกให้ไว้ด้วย เพื่อให้เห็นว่าถ้าไม่เลือกจะได้รูปอะไร
 */

interface PlanGroup { group: string; images: string[] }
interface RoomTypeImage { project: string; name: string; sqm: number; imageUrl: string }
interface Catalog { plans: PlanGroup[]; roomTypes: RoomTypeImage[] }

let cached: Catalog | null = null;

const loadCatalog = async (): Promise<Catalog> => {
  if (cached) return cached;
  const res = await apiFetch<{ data: Catalog }>('/api/room-type-images');
  cached = { plans: res.data?.plans ?? [], roomTypes: res.data?.roomTypes ?? [] };
  return cached;
};

const Thumb: React.FC<{ src: string; selected?: boolean; label: string; sub?: string; onClick?: () => void; disabled?: boolean }> = ({
  src, selected, label, sub, onClick, disabled,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={src}
    className={cn(
      'group relative flex flex-col rounded-lg border bg-white overflow-hidden text-left transition-all disabled:opacity-50',
      selected ? 'border-[#c9a84c] ring-2 ring-[#c9a84c]/30' : 'border-slate-200 hover:border-slate-400',
    )}
  >
    <span className="block aspect-[4/3] bg-slate-50">
      <img src={src} alt={label} loading="lazy" className="w-full h-full object-contain" />
    </span>
    {selected && (
      <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#c9a84c] text-white flex items-center justify-center">
        <Check size={12} strokeWidth={3} />
      </span>
    )}
    <span className="px-1.5 py-1 border-t border-slate-100">
      <span className="block text-[10px] font-black text-slate-700 truncate">{label}</span>
      {sub && <span className="block text-[9px] font-bold text-slate-400 truncate">{sub}</span>}
    </span>
  </button>
);

export const RoomTypeImagePicker: React.FC<{
  value: string;
  /** รูปที่ระบบจะเลือกให้ถ้าไม่ได้เลือกเอง */
  autoImage?: string;
  /** โครงการของห้อง — ใช้เรียงรูปแบบห้องของโครงการนี้ขึ้นก่อน */
  project?: string;
  disabled?: boolean;
  error?: string;
  onChange: (value: string) => void;
}> = ({ value, autoImage, project, disabled, error, onChange }) => {
  const [open, setOpen] = React.useState(false);
  const [catalog, setCatalog] = React.useState<Catalog | null>(cached);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open || catalog) return;
    setLoading(true);
    setLoadError(null);
    loadCatalog()
      .then(setCatalog)
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'โหลดรายการรูปไม่ได้'))
      .finally(() => setLoading(false));
  }, [open, catalog]);

  const chosen = String(value ?? '').trim();
  const shown = chosen || String(autoImage ?? '').trim();

  const roomTypes = React.useMemo(() => {
    const list = catalog?.roomTypes ?? [];
    const p = String(project ?? '').trim().toLowerCase();
    if (!p) return list;
    // รูปแบบห้องของโครงการนี้ขึ้นก่อน ที่เหลือตามเดิม
    return [...list].sort((a, b) => Number(b.project.toLowerCase() === p) - Number(a.project.toLowerCase() === p));
  }, [catalog, project]);

  const pick = (url: string) => { onChange(url); setOpen(false); };

  return (
    <div className="sm:col-span-3 flex flex-col gap-1">
      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Room Type Image</span>

      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-2">
        <span className="shrink-0 w-24 aspect-[4/3] rounded-md bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center">
          {shown ? (
            <img src={shown} alt="รูปที่ใช้อยู่" className="w-full h-full object-contain" />
          ) : (
            <ImageOff size={18} className="text-slate-300" />
          )}
        </span>

        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
          <p className="text-[10px] font-black text-slate-700">
            {chosen ? 'เลือกไว้เอง' : <>ระบบเลือกอัตโนมัติ<span className="text-slate-400 font-bold"> — เลือกเองได้ถ้าไม่ตรง</span></>}
          </p>
          <p className="text-[10px] font-mono text-slate-400 break-all leading-snug">{shown || '— ไม่มีรูป —'}</p>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => setOpen((v) => !v)} disabled={disabled}
              className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[10px] font-black uppercase tracking-wide inline-flex items-center gap-1 hover:border-slate-900 disabled:opacity-50">
              <Images size={11} /> {open ? 'ปิดรายการ' : 'เลือกรูป'}
            </button>
            {chosen && (
              <button type="button" onClick={() => onChange('')} disabled={disabled}
                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[10px] font-black uppercase tracking-wide inline-flex items-center gap-1 hover:border-slate-900 disabled:opacity-50">
                <RotateCcw size={11} /> กลับไปใช้อัตโนมัติ
              </button>
            )}
          </div>

          <input
            type="text"
            value={value ?? ''}
            disabled={disabled}
            placeholder="หรือวาง URL รูปเอง (เว้นว่าง = อัตโนมัติ)"
            onChange={(e) => onChange(e.target.value)}
            className={cn(
              'h-8 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-bold text-slate-900 w-full',
              'focus:outline-none focus:border-[#c9a84c] focus:ring-2 focus:ring-[#c9a84c]/20',
              disabled && 'bg-slate-50 text-slate-400',
              error && 'border-rose-400 ring-2 ring-rose-100',
            )}
          />
          {error && <span className="text-[10px] font-bold text-rose-600">{error}</span>}
        </div>
      </div>

      {open && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 max-h-80 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">เลือกรูป Room Type</span>
            <button type="button" onClick={() => setOpen(false)} className="p-1 rounded hover:bg-white text-slate-400" aria-label="ปิด"><X size={13} /></button>
          </div>

          {loading && <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> กำลังโหลดรายการรูป…</p>}
          {loadError && <p className="text-[11px] font-bold text-rose-600">โหลดรายการรูปไม่ได้: {loadError}</p>}

          {catalog && (
            <div className="space-y-3">
              {autoImage && (
                <section>
                  <h5 className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1.5">ค่าอัตโนมัติของห้องนี้</h5>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    <Thumb src={autoImage} label="อัตโนมัติ" sub={autoImage.split('/').pop()} selected={!chosen} disabled={disabled} onClick={() => pick('')} />
                  </div>
                </section>
              )}

              {roomTypes.length > 0 && (
                <section>
                  <h5 className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1.5">แบบห้องที่ตั้งไว้ใน Project Management</h5>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {roomTypes.map((t) => (
                      <Thumb key={`${t.project}|${t.name}`} src={t.imageUrl} label={t.name}
                        sub={`${t.project}${t.sqm ? ` · ${t.sqm} ตร.ม.` : ''}`}
                        selected={chosen === t.imageUrl} disabled={disabled} onClick={() => pick(t.imageUrl)} />
                    ))}
                  </div>
                </section>
              )}

              {catalog.plans.map((g) => (
                <section key={g.group}>
                  <h5 className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1.5">{g.group} <span className="text-slate-300">({g.images.length})</span></h5>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {g.images.map((src) => (
                      <Thumb key={src} src={src} label={src.split('/').pop() ?? src} selected={chosen === src} disabled={disabled} onClick={() => pick(src)} />
                    ))}
                  </div>
                </section>
              ))}

              {!autoImage && !roomTypes.length && !catalog.plans.length && (
                <p className="text-[11px] font-bold text-slate-400">ไม่พบรูปให้เลือก</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
