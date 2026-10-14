import React, { useState } from 'react';
import { BedDouble, Plus, Pencil, Trash2, DoorOpen, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { createRoomType, deleteRoomType, listRoomCodesByType, updateRoomType, type ProjectDetail, type RoomTypeInfo, type TypeUsage } from '../../services/projects';
import { makeThumbnail, readAsDataUrl } from '../../lib/image';
import { Field, FileDrop, Modal, btnGhost, btnPrimary, inputCls, useToast, Toast } from './ui';
import { cn, formatCurrency } from '../../lib/utils';

/** Room Template — แบบห้องมาตรฐานของโครงการ (ขนาด ห้องนอน ห้องน้ำ ราคามาตรฐาน รูป) ใช้ตอนสร้างห้อง */
export const RoomTypesPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void }> = ({ project, canManage, onChanged }) => {
  const { toast, ok, err } = useToast();
  // 'new' = ฟอร์มเปล่า · { name } = ฟอร์มที่เติมชื่อมาจากประเภทที่ห้องใช้อยู่แล้ว
  const [edit, setEdit] = useState<RoomTypeInfo | 'new' | { name: string } | null>(null);
  const missing = project.typesWithoutTemplate ?? [];
  const remove = async (t: RoomTypeInfo) => {
    if (!window.confirm(`Delete room type "${t.name}"? Existing units keep their values.`)) return;
    try { await deleteRoomType(t.id); ok('Room type deleted'); onChanged(); } catch (e) { err(e); }
  };
  return (
    <div className="space-y-3">
      <Toast toast={toast} />
      <div className="flex items-center gap-2">
        <p className="text-xs text-slate-500">Templates pre-fill type, size and standard price when generating units. Editing a template can also update its available units.</p>
        {canManage && <button onClick={() => setEdit('new')} className={cn(btnPrimary, 'ml-auto shrink-0')}><Plus size={14} /> Add Room Type</button>}
      </div>

      {/* ประเภทที่ห้องจริงใช้อยู่แต่ยังไม่มีแม่แบบ — เหตุผลที่หน้านี้เคยขึ้นว่างทั้งที่ห้องมีประเภทครบ */}
      {missing.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-black text-amber-900 uppercase tracking-wide">
                {missing.length} type{missing.length > 1 ? 's' : ''} used by units but not set up as a template
              </div>
              <p className="text-[11px] text-amber-800/80 mt-0.5">
                Units already carry these types. Adding a template lets you set the standard size, price and plan image for them.
              </p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {missing.map((t) => (
                  <button
                    key={t.name}
                    onClick={() => canManage && setEdit({ name: t.name })}
                    disabled={!canManage}
                    className={cn(
                      'rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-left transition-colors',
                      canManage ? 'hover:border-amber-500 cursor-pointer' : 'cursor-default',
                    )}
                    title={canManage ? `Add template for "${t.name}"` : undefined}
                  >
                    <span className="text-xs font-bold text-slate-900">{t.name}</span>
                    <span className="text-[10px] text-slate-500 ml-2">{t.units} unit{t.units > 1 ? 's' : ''}</span>
                    {canManage && <Plus size={11} className="inline ml-1.5 text-amber-600" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {project.roomTypes.map((t) => (
          <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex gap-3">
            {t.imageUrl ? <img src={t.imageUrl} alt="" className="w-20 h-20 rounded-xl object-cover border" /> : <div className="w-20 h-20 rounded-xl bg-slate-50 border flex items-center justify-center text-slate-300"><BedDouble size={26} /></div>}
            <div className="min-w-0 flex-1">
              <div className="font-display font-black text-slate-900 truncate">{t.name}</div>
              <div className="text-[11px] text-slate-500 space-y-0.5 mt-1">
                <div>{t.sqm ? `${t.sqm} SQM` : 'size not set'} · {t.bedrooms} bed · {t.bathrooms} bath</div>
                <div className="font-bold text-[#8a6d1d]">{t.standardPrice ? `${formatCurrency(t.standardPrice)} THB` : 'no standard price'}</div>
                {t.description && <div className="text-slate-400 truncate">{t.description}</div>}
              </div>
              <UnitUsage project={project.name} type={t} />
              {canManage && <div className="flex gap-1 mt-2"><button onClick={() => setEdit(t)} className={btnGhost}><Pencil size={12} /> Edit</button><button onClick={() => remove(t)} className={cn(btnGhost, 'text-rose-600 border-rose-200')}><Trash2 size={12} /></button></div>}
            </div>
          </div>
        ))}
        {!project.roomTypes.length && <div className="sm:col-span-2 xl:col-span-3 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No room types yet. Example: 1 Bedroom · 35 SQM · 1 bath · standard price.</div>}
      </div>
      {edit && <RoomTypeModal projectId={project.id} type={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onDone={(m) => { ok(m); setEdit(null); onChanged(); }} onError={err} />}
    </div>
  );
};

/** เลขห้องที่โชว์ในการ์ด — เกินนี้บอกเป็นจำนวนแทน ไม่ยัดหลายร้อยช่องลงการ์ดเล็ก */
const MAX_CODES = 120;

/**
 * ห้องจริงที่ใช้แบบนี้ — จำนวน / ว่างกี่ห้อง / อยู่ตึกไหน และกดดูเลขห้องได้
 * เลขห้องดึงตอนกดเท่านั้น ไม่โหลดมารอไว้ทุกแบบ (โครงการใหญ่มีหลายร้อยห้องต่อแบบ)
 */
const UnitUsage: React.FC<{ project: string; type: RoomTypeInfo }> = ({ project, type }) => {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<{ Room: string; Building: string }[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState('');

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || rooms || loading) return;
    setLoading(true);
    setFailed('');
    try {
      const r = await listRoomCodesByType(project, type.name);
      setRooms(r.rooms);
      setTotal(r.total);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Could not load units');
    } finally {
      setLoading(false);
    }
  };

  if (!type.units) {
    return <div className="mt-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wide">no units use this type yet</div>;
  }
  return (
    <div className="mt-1.5">
      <button onClick={toggle} className="flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900">
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <DoorOpen size={12} />
        {type.units} unit{type.units > 1 ? 's' : ''}
        <span className="font-normal text-slate-500">
          · {type.available} available{type.buildings.length ? ` · ${type.buildings.join(' ')}` : ''}
        </span>
      </button>
      {open && (
        <div className="mt-1.5 text-[10px] leading-relaxed">
          {loading && <span className="text-slate-400">Loading…</span>}
          {failed && <span className="text-rose-600">{failed}</span>}
          {rooms && (
            <>
              <div className="flex flex-wrap gap-1">
                {rooms.slice(0, MAX_CODES).map((r) => (
                  <span key={`${r.Building}-${r.Room}`} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">{r.Room}</span>
                ))}
              </div>
              {/* นับจาก total ของทั้งชุด ไม่ใช่จากที่ดึงมาได้ — API คืนได้ครั้งละ 500 ห้อง ถ้านับจากที่ดึงมาจะบอกตัวเลขขาด */}
              {total > Math.min(rooms.length, MAX_CODES) && (
                <div className="text-slate-400 mt-1">+{total - Math.min(rooms.length, MAX_CODES)} more — open Room Manager to see all</div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

const RoomTypeModal: React.FC<{ projectId: string; type?: RoomTypeInfo | { name: string }; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ projectId, type, onClose, onDone, onError }) => {
  // แบบที่มีอยู่แล้วจะมี id — ที่มีแค่ชื่อคือฟอร์มสร้างใหม่ที่เติมชื่อมาจากประเภทที่ห้องใช้อยู่
  const existing = type && 'id' in type ? type : undefined;
  const [form, setForm] = useState({ name: type?.name ?? '', sqm: existing?.sqm ?? 35, bedrooms: existing?.bedrooms ?? 1, bathrooms: existing?.bathrooms ?? 1, standardPrice: existing?.standardPrice ?? 0, description: existing?.description ?? '', applyToRooms: false });
  const [image, setImage] = useState<string | undefined>(existing?.imageUrl || undefined);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const body = { ...form, ...(image !== (existing?.imageUrl || undefined) ? { image: image ?? '' } : {}) };
      if (existing) { const r = await updateRoomType(existing.id, body); onDone(`Room type updated${r.applied ? ` · ${r.applied} available units refreshed` : ''}`); }
      else { await createRoomType(projectId, body); onDone(`Room type "${form.name}" created`); }
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={existing ? `Edit room type · ${existing.name}` : type ? `Add Room Type · ${type.name}` : 'Add Room Type'} onClose={onClose} footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !form.name.trim()} className={btnPrimary}>{busy ? 'Saving…' : existing ? 'Save' : 'Create'}</button></>}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Name" required className="col-span-2"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="1 Bedroom" /></Field>
        <Field label="SQM"><input type="number" step="0.01" min={0} className={inputCls} value={form.sqm} onChange={(e) => setForm({ ...form, sqm: Number(e.target.value) })} /></Field>
        <Field label="Standard price"><input type="number" min={0} step={1000} className={inputCls} value={form.standardPrice} onChange={(e) => setForm({ ...form, standardPrice: Number(e.target.value) })} /></Field>
        <Field label="Bedrooms"><input type="number" min={0} className={inputCls} value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: Number(e.target.value) })} /></Field>
        <Field label="Bathrooms"><input type="number" min={0} className={inputCls} value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: Number(e.target.value) })} /></Field>
        <Field label="Description" className="col-span-2 sm:col-span-4"><input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Unit plan image" className="col-span-2 sm:col-span-4"><FileDrop accept="image/png,image/jpeg,image/webp,image/svg+xml" label="Upload unit plan / photo" hint="PNG · JPG · WebP · SVG" preview={image} onFile={async (f) => setImage(await makeThumbnail(await readAsDataUrl(f), 1600, f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'))} onClear={() => setImage(undefined)} /></Field>
        {/* applyToRooms รองรับแค่ตอนแก้ (PATCH) ตอนสร้างใหม่ (POST) ส่งไปก็ไม่มีผล จึงไม่โชว์ให้เข้าใจผิด */}
        {existing && <label className="col-span-2 sm:col-span-4 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={form.applyToRooms} onChange={(e) => setForm({ ...form, applyToRooms: e.target.checked })} /> Also update size / standard price of <b>available</b> units of this type</label>}
      </div>
    </Modal>
  );
};
