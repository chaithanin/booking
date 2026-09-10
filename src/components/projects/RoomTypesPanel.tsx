import React, { useState } from 'react';
import { BedDouble, Plus, Pencil, Trash2 } from 'lucide-react';
import { createRoomType, deleteRoomType, updateRoomType, type ProjectDetail, type RoomTypeInfo } from '../../services/projects';
import { makeThumbnail, readAsDataUrl } from '../../lib/image';
import { Field, FileDrop, Modal, btnGhost, btnPrimary, inputCls, useToast, Toast } from './ui';
import { cn, formatCurrency } from '../../lib/utils';

/** Room Template — แบบห้องมาตรฐานของโครงการ (ขนาด ห้องนอน ห้องน้ำ ราคามาตรฐาน รูป) ใช้ตอนสร้างห้อง */
export const RoomTypesPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void }> = ({ project, canManage, onChanged }) => {
  const { toast, ok, err } = useToast();
  const [edit, setEdit] = useState<RoomTypeInfo | 'new' | null>(null);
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

const RoomTypeModal: React.FC<{ projectId: string; type?: RoomTypeInfo; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ projectId, type, onClose, onDone, onError }) => {
  const [form, setForm] = useState({ name: type?.name ?? '', sqm: type?.sqm ?? 35, bedrooms: type?.bedrooms ?? 1, bathrooms: type?.bathrooms ?? 1, standardPrice: type?.standardPrice ?? 0, description: type?.description ?? '', applyToRooms: false });
  const [image, setImage] = useState<string | undefined>(type?.imageUrl || undefined);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const body = { ...form, ...(image !== (type?.imageUrl || undefined) ? { image: image ?? '' } : {}) };
      if (type) { const r = await updateRoomType(type.id, body); onDone(`Room type updated${r.applied ? ` · ${r.applied} available units refreshed` : ''}`); }
      else { await createRoomType(projectId, body); onDone(`Room type "${form.name}" created`); }
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={type ? `Edit room type · ${type.name}` : 'Add Room Type'} onClose={onClose} footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !form.name.trim()} className={btnPrimary}>{busy ? 'Saving…' : type ? 'Save' : 'Create'}</button></>}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Name" required className="col-span-2"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="1 Bedroom" /></Field>
        <Field label="SQM"><input type="number" step="0.01" min={0} className={inputCls} value={form.sqm} onChange={(e) => setForm({ ...form, sqm: Number(e.target.value) })} /></Field>
        <Field label="Standard price"><input type="number" min={0} step={1000} className={inputCls} value={form.standardPrice} onChange={(e) => setForm({ ...form, standardPrice: Number(e.target.value) })} /></Field>
        <Field label="Bedrooms"><input type="number" min={0} className={inputCls} value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: Number(e.target.value) })} /></Field>
        <Field label="Bathrooms"><input type="number" min={0} className={inputCls} value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: Number(e.target.value) })} /></Field>
        <Field label="Description" className="col-span-2 sm:col-span-4"><input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Unit plan image" className="col-span-2 sm:col-span-4"><FileDrop accept="image/png,image/jpeg,image/webp,image/svg+xml" label="Upload unit plan / photo" hint="PNG · JPG · WebP · SVG" preview={image} onFile={async (f) => setImage(await makeThumbnail(await readAsDataUrl(f), 1600, f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'))} onClear={() => setImage(undefined)} /></Field>
        {type && <label className="col-span-2 sm:col-span-4 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={form.applyToRooms} onChange={(e) => setForm({ ...form, applyToRooms: e.target.checked })} /> Also update size / standard price of <b>available</b> units of this type</label>}
      </div>
    </Modal>
  );
};
