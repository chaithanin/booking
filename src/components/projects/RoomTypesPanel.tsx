import React, { useState } from 'react';
import { BedDouble, Plus, Pencil, Trash2, DoorOpen, ChevronDown, ChevronRight, AlertTriangle, Wand2, Table2, Combine, X, Images } from 'lucide-react';
import { createRoomType, deleteRoomType, generateRoomTypes, listRoomCodesByType, updateRoomType, type ActualFromUnits, type PlannedRoomType, type ProjectDetail, type RoomTypeInfo, type RoomTypePlan, type TypeFloorCell, type TypeUsage } from '../../services/projects';
import { LOGO_ACCEPT, makeThumbnail, readAsDataUrl } from '../../lib/image';
import { Field, FileDrop, Modal, btnGhost, btnPrimary, inputCls, useToast, Toast } from './ui';
import { cn, formatCurrency } from '../../lib/utils';
import { matchFilesToTypes } from '../../lib/matchTypeImages';

/**
 * อัปรูปแบบห้องหลายแบบพร้อมกัน โดยจับคู่จากชื่อไฟล์
 *
 * LOVEIT มีแบบห้อง 42 แบบ การอัปทีละแบบคือเปิดฟอร์ม เลือกไฟล์ กดบันทึก 42 รอบ
 * ตั้งชื่อไฟล์ว่า "A-TYPE-001.jpg" แล้วลากมาทั้งโฟลเดอร์จบในครั้งเดียว
 *
 * แสดงผลการจับคู่ให้ดูก่อนเสมอ ยังไม่อัปอะไรจนกว่าจะกดยืนยัน — และไฟล์ที่จับคู่ไม่ได้
 * กับแบบที่มีไฟล์มาให้หลายอัน จะถูกบอกออกมา ไม่เดาแทน
 */
const BulkImages: React.FC<{ project: ProjectDetail; onDone: (msg: string) => void; onError: (e: unknown) => void }> = ({ project, onDone, onError }) => {
  const input = React.useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);

  const plan = matchFilesToTypes(files.map((f) => f.name), project.roomTypes.map((t) => t.name));
  const byName = new Map(project.roomTypes.map((t) => [t.name, t]));
  const byFile = new Map(files.map((f) => [f.name, f]));

  const run = async () => {
    setBusy(true);
    setDone(0);
    let n = 0;
    try {
      for (const m of plan.matched) {
        const file = byFile.get(m.fileName);
        const type = byName.get(m.typeName);
        if (!file || !type) continue;
        // ย่อก่อนส่งเหมือนตอนอัปทีละแบบ — ไฟล์จากกล้องหรือสแกนใหญ่เกินเพดานของเซิร์ฟเวอร์
        const image = await makeThumbnail(await readAsDataUrl(file), 1600, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
        await updateRoomType(type.id, { image });
        n++;
        setDone(n);
      }
      setFiles([]);
      if (input.current) input.current.value = '';
      onDone(`อัปรูปแล้ว ${n} แบบ`);
    } catch (e) { onError(e); } finally { setBusy(false); }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={LOGO_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
      />
      <button onClick={() => input.current?.click()} className={cn(btnGhost, 'shrink-0')} title="ตั้งชื่อไฟล์ตามชื่อแบบห้อง เช่น A-TYPE-001.jpg แล้วเลือกมาทั้งหมดทีเดียว">
        <Images size={14} /> อัปรูปหลายแบบ
      </button>

      {files.length > 0 && (
        <Modal
          title={`อัปรูปแบบห้อง ${files.length} ไฟล์`}
          onClose={() => { if (!busy) { setFiles([]); if (input.current) input.current.value = ''; } }}
          footer={
            <>
              <button onClick={() => { setFiles([]); if (input.current) input.current.value = ''; }} disabled={busy} className={btnGhost}>ยกเลิก</button>
              <button onClick={run} disabled={busy || !plan.matched.length} className={btnPrimary}>
                {busy ? `กำลังอัป ${done}/${plan.matched.length}…` : `อัป ${plan.matched.length} แบบ`}
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-slate-500">จับคู่จากชื่อไฟล์ — ตัวพิมพ์ ขีด ขีดล่าง และช่องว่างไม่มีผล</p>
            {plan.matched.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="text-[11px] font-black text-emerald-900 uppercase tracking-wide mb-1.5">จับคู่ได้ {plan.matched.length} แบบ</div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {plan.matched.map((m) => (
                    <div key={m.fileName} className="text-[11px] text-slate-700 flex items-baseline gap-1.5">
                      <span className="truncate max-w-[45%] text-slate-500">{m.fileName}</span>
                      <span className="text-slate-400">→</span>
                      <b className="truncate">{m.typeName}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {plan.conflicts.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-3">
                <div className="text-[11px] font-black text-amber-900 uppercase tracking-wide mb-1.5">มีหลายไฟล์ชี้แบบเดียวกัน {plan.conflicts.length} แบบ — ข้ามไว้</div>
                {plan.conflicts.map((c) => (
                  <div key={c.typeName} className="text-[11px] text-slate-700"><b>{c.typeName}</b> ← {c.files.join(' · ')}</div>
                ))}
              </div>
            )}
            {plan.unmatched.length > 0 && (
              <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                <div className="text-[11px] font-black text-slate-700 uppercase tracking-wide mb-1.5">ไม่ตรงกับแบบไหน {plan.unmatched.length} ไฟล์ — ข้ามไว้</div>
                <div className="text-[11px] text-slate-500 break-words">{plan.unmatched.join(' · ')}</div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
};

/** Room Template — แบบห้องมาตรฐานของโครงการ (ขนาด ห้องนอน ห้องน้ำ ราคามาตรฐาน รูป) ใช้ตอนสร้างห้อง */
export const RoomTypesPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void }> = ({ project, canManage, onChanged }) => {
  const { toast, ok, err } = useToast();
  // 'new' = ฟอร์มเปล่า · { name } = ฟอร์มที่เติมชื่อมาจากประเภทที่ห้องใช้อยู่แล้ว
  const [edit, setEdit] = useState<RoomTypeInfo | 'new' | { name: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [plan, setPlan] = useState<RoomTypePlan | null>(null);
  const missing = project.typesWithoutTemplate ?? [];

  // ดูแผนก่อนเสมอ ยังไม่เขียนอะไรจนกว่าจะกดยืนยันในหน้าต่างที่เปิดขึ้นมา
  const preview = async () => {
    setGenerating(true);
    // แยกตามตึกเป็นค่าตั้งต้น — ชื่อประเภทเดียวกันคนละตึกมักเป็นคนละผังและคนละขนาดจริง
    try { setPlan(await generateRoomTypes(project.id, false, true)); } catch (e) { err(e); } finally { setGenerating(false); }
  };
  const remove = async (t: RoomTypeInfo) => {
    if (!window.confirm(`Delete room type "${t.name}"? Existing units keep their values.`)) return;
    try { await deleteRoomType(t.id); ok('Room type deleted'); onChanged(); } catch (e) { err(e); }
  };
  return (
    <div className="space-y-3">
      <Toast toast={toast} />
      <div className="flex items-center gap-2">
        <p className="text-xs text-slate-500">Templates pre-fill type, size and standard price when generating units. Editing a template can also update its available units.</p>
        {canManage && <button onClick={preview} disabled={generating} className={cn(btnGhost, 'ml-auto shrink-0')} title="สรุปแบบห้องจากประเภทที่ห้องจริงใช้อยู่ แล้วสร้างให้ทีเดียว"><Wand2 size={14} /> {generating ? 'Reading units…' : 'Generate from units'}</button>}
        {canManage && !!project.roomTypes.length && <BulkImages project={project} onDone={(m) => { ok(m); onChanged(); }} onError={err} />}
        {canManage && <button onClick={() => setEdit('new')} className={cn(btnPrimary, 'shrink-0')}><Plus size={14} /> Add Room Type</button>}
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
              {t.combinesTypes && (
                <div className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-[#f6efdc] border border-[#c9a84c] px-1.5 py-0.5 text-[10px] font-black text-[#6b5312]" title="ห้องติดกันที่ขายรวมเป็นยูนิตเดียว">
                  <Combine size={10} /> {t.combinesTypes}
                </div>
              )}
              <div className="text-[11px] text-slate-500 space-y-0.5 mt-1">
                <div>{t.sqm ? `${t.sqm} SQM` : 'size not set'} · {t.bedrooms} bed · {t.bathrooms} bath</div>
                <div className="font-bold text-[#8a6d1d]">{t.standardPrice ? `${formatCurrency(t.standardPrice)} THB` : 'no standard price'}</div>
                {t.description && <div className="text-slate-400 truncate">{t.description}</div>}
              </div>
              <ActualFromMatrix actual={t.actual} templateSqm={t.sqm} templatePrice={t.standardPrice} />
              <UnitUsage project={project.name} type={t} />
              {canManage && <div className="flex gap-1 mt-2"><button onClick={() => setEdit(t)} className={btnGhost}><Pencil size={12} /> Edit</button><button onClick={() => remove(t)} className={cn(btnGhost, 'text-rose-600 border-rose-200')}><Trash2 size={12} /></button></div>}
            </div>
          </div>
        ))}
        {!project.roomTypes.length && <div className="sm:col-span-2 xl:col-span-3 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No room types yet. Example: 1 Bedroom · 35 SQM · 1 bath · standard price.</div>}
      </div>
      <TypeFloorMatrix cells={project.typeMatrix ?? []} />
      {edit && <RoomTypeModal projectId={project.id} allTypes={project.roomTypes} type={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onDone={(m) => { ok(m); setEdit(null); onChanged(); }} onError={err} />}
      {plan && <GeneratePlanModal projectId={project.id} plan={plan} onClose={() => setPlan(null)} onDone={(m) => { ok(m); setPlan(null); onChanged(); }} onError={err} />}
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

const RoomTypeModal: React.FC<{ projectId: string; allTypes: RoomTypeInfo[]; type?: RoomTypeInfo | { name: string }; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ projectId, allTypes, type, onClose, onDone, onError }) => {
  // แบบที่มีอยู่แล้วจะมี id — ที่มีแค่ชื่อคือฟอร์มสร้างใหม่ที่เติมชื่อมาจากประเภทที่ห้องใช้อยู่
  const existing = type && 'id' in type ? type : undefined;
  const [form, setForm] = useState({ name: type?.name ?? '', sqm: existing?.sqm ?? 35, bedrooms: existing?.bedrooms ?? 1, bathrooms: existing?.bathrooms ?? 1, standardPrice: existing?.standardPrice ?? 0, description: existing?.description ?? '', applyToRooms: false });
  /** แบบที่เอามารวมกัน (ห้องติดกันขายรวมเป็นยูนิตเดียว) — ว่าง = แบบเดี่ยว */
  const [combines, setCombines] = useState<string[]>(existing?.combinesTypes ? existing.combinesTypes.split('+').map((x) => x.trim()).filter(Boolean) : []);
  const pickable = allTypes.filter((t) => t.name !== form.name && !combines.includes(t.name) && !t.combinesTypes);
  const addPart = (name: string) => {
    if (!name || combines.includes(name) || combines.length >= 4) return;
    const next = [...combines, name];
    setCombines(next);
    // เติมขนาด/ราคารวมให้เป็นค่าตั้งต้น แก้ทับได้
    const parts = allTypes.filter((t) => next.includes(t.name));
    setForm((f) => ({
      ...f,
      sqm: Math.round(parts.reduce((s, t) => s + (t.sqm || 0), 0) * 100) / 100,
      standardPrice: parts.reduce((s, t) => s + (t.standardPrice || 0), 0),
      bedrooms: parts.reduce((s, t) => s + (t.bedrooms || 0), 0),
      bathrooms: parts.reduce((s, t) => s + (t.bathrooms || 0), 0),
      name: f.name || `${next.join(' + ')}`,
    }));
  };
  const [image, setImage] = useState<string | undefined>(existing?.imageUrl || undefined);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const body = { ...form, combinesTypes: combines.join(' + '), ...(image !== (existing?.imageUrl || undefined) ? { image: image ?? '' } : {}) };
      if (existing) {
        const r = await updateRoomType(existing.id, body);
        onDone(`Room type updated${r.renamed ? ` · ${r.renamed} units renamed to match` : ''}${r.imagesApplied ? ` · ${r.imagesApplied} units got the new image` : ''}${r.applied ? ` · ${r.applied} available units refreshed` : ''}`);
      }
      else { await createRoomType(projectId, body); onDone(`Room type "${form.name}" created`); }
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={existing ? `Edit room type · ${existing.name}` : type ? `Add Room Type · ${type.name}` : 'Add Room Type'} onClose={onClose} footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !form.name.trim() || combines.length === 1} className={btnPrimary}>{busy ? 'Saving…' : existing ? 'Save' : 'Create'}</button></>}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Name" required className="col-span-2"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="1 Bedroom" /></Field>
        <Field label="SQM"><input type="number" step="0.01" min={0} className={inputCls} value={form.sqm} onChange={(e) => setForm({ ...form, sqm: Number(e.target.value) })} /></Field>
        <Field label="Standard price"><input type="number" min={0} step={1000} className={inputCls} value={form.standardPrice} onChange={(e) => setForm({ ...form, standardPrice: Number(e.target.value) })} /></Field>
        <Field label="Bedrooms"><input type="number" min={0} className={inputCls} value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: Number(e.target.value) })} /></Field>
        <Field label="Bathrooms"><input type="number" min={0} className={inputCls} value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: Number(e.target.value) })} /></Field>
        <Field
          label="Combined from (adjacent units sold as one)"
          hint="เลือกแบบห้องที่เอามาต่อกัน เช่น TYPE 007 + TYPE 008 — ขนาด ราคา ห้องนอน ห้องน้ำ จะรวมให้เป็นค่าตั้งต้น แก้ทับได้"
          className="col-span-2 sm:col-span-4"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {combines.map((name) => (
                <span key={name} className="inline-flex items-center gap-1 rounded-lg bg-[#f6efdc] border border-[#c9a84c] px-2 py-1 text-[11px] font-bold text-[#6b5312]">
                  {name}
                  <button type="button" onClick={() => setCombines(combines.filter((n) => n !== name))} className="text-[#8a6d1d] hover:text-rose-600"><X size={11} /></button>
                </span>
              ))}
              {!combines.length && <span className="text-[11px] text-slate-400">แบบเดี่ยว — ไม่ได้รวมห้อง</span>}
            </div>
            {combines.length < 4 && (
              <select className={inputCls} value="" onChange={(e) => { addPart(e.target.value); e.currentTarget.value = ''; }}>
                <option value="">+ เพิ่มแบบที่เอามารวม…</option>
                {pickable.map((t) => <option key={t.id} value={t.name}>{t.name}{t.sqm ? ` · ${t.sqm} ตร.ม.` : ''}</option>)}
              </select>
            )}
            {combines.length === 1 && <p className="text-[11px] font-bold text-rose-600">ต้องเลือกอย่างน้อย 2 แบบ ไม่งั้นไม่นับว่าเป็นการรวมห้อง</p>}
          </div>
        </Field>
        <Field label="Description" className="col-span-2 sm:col-span-4"><input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Unit plan image" className="col-span-2 sm:col-span-4"><FileDrop accept={LOGO_ACCEPT} label="Upload unit plan / photo" hint="PNG · JPG · WebP" preview={image} onFile={async (f) => setImage(await makeThumbnail(await readAsDataUrl(f), 1600, f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'))} onClear={() => setImage(undefined)} /></Field>
        {/* applyToRooms รองรับแค่ตอนแก้ (PATCH) ตอนสร้างใหม่ (POST) ส่งไปก็ไม่มีผล จึงไม่โชว์ให้เข้าใจผิด */}
        {existing && <label className="col-span-2 sm:col-span-4 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={form.applyToRooms} onChange={(e) => setForm({ ...form, applyToRooms: e.target.checked })} /> Also update size / standard price of <b>available</b> units of this type</label>}
      </div>
    </Modal>
  );
};

/**
 * ดูแผนก่อนสร้าง — สรุปมาจากประเภทที่ห้องจริงใช้อยู่ (ช่อง Type ในหน้า Room Manager / Matrix)
 *
 * ขนาดกับราคาใช้**ค่าที่พบบ่อยที่สุด**ในกลุ่ม ไม่ใช่ค่าเฉลี่ย เพราะค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง
 * จำนวนห้องน้ำไม่มีในข้อมูลห้องเลย จึงตั้ง 0 ไว้ให้กรอกเอง — บอกไว้ในหน้าต่างนี้ตรงๆ
 */
const GeneratePlanModal: React.FC<{ projectId: string; plan: RoomTypePlan; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ projectId, plan: first, onClose, onDone, onError }) => {
  const [busy, setBusy] = useState(false);
  const [perBuilding, setPerBuilding] = useState(true);
  const [plan, setPlan] = useState(first);
  const [loading, setLoading] = useState(false);
  const todo = plan.types.filter((t) => !t.exists);

  // นับแบบห้องต่อตึก ให้เทียบกับที่นับไว้เองได้ว่าตรงไหม
  const perBuildingCount = React.useMemo(() => {
    const m = new Map<string, { types: number; sqm: Set<number> }>();
    for (const t of plan.types) {
      const b = t.buildings.length === 1 ? t.buildings[0] : t.buildings.join(' ') || '—';
      const row = m.get(b) ?? { types: 0, sqm: new Set<number>() };
      row.types++;
      if (t.sqm) row.sqm.add(t.sqm);
      m.set(b, row);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [plan.types]);

  const reload = async (next: boolean) => {
    setPerBuilding(next);
    setLoading(true);
    try { setPlan(await generateRoomTypes(projectId, false, next)); } catch (e) { onError(e); } finally { setLoading(false); }
  };
  const warn = (t: PlannedRoomType) => {
    const w: string[] = [];
    if (t.bedrooms === null) w.push('bedrooms unknown → 0');
    if (t.sqm === null) w.push('no size on any unit');
    if (t.standardPrice === null) w.push('no price on any unit');
    if (t.sqmRange && t.sqmRange.max - t.sqmRange.min > 5) w.push(`sizes vary ${t.sqmRange.min}–${t.sqmRange.max}`);
    return w;
  };
  const apply = async () => {
    setBusy(true);
    try {
      const r = await generateRoomTypes(projectId, true, perBuilding);
      onDone(`Created ${r.created} room type${r.created === 1 ? '' : 's'} from units`);
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal
      title="Generate room types from units"
      onClose={onClose}
      footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={apply} disabled={busy || !todo.length} className={btnPrimary}>{busy ? 'Creating…' : `Create ${todo.length} room type${todo.length === 1 ? '' : 's'}`}</button></>}
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-500">
          Summarised from the <b>Type</b> each unit already carries — the same data the matrix uses. Size and standard price are the
          most common value among those units, not the average. Existing templates are kept as they are, and no unit is changed.
        </p>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
          <input type="checkbox" checked={perBuilding} disabled={loading || busy} onChange={(e) => reload(e.target.checked)} />
          Separate room types per building
          <span className="font-normal text-slate-400">— same type name in another building becomes its own template ("A · Studio")</span>
        </label>
        {perBuildingCount.length > 1 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {perBuildingCount.map(([b, row]) => (
              <span key={b} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                <b className="text-slate-900">{b}</b> · {row.types} type{row.types === 1 ? '' : 's'}
                <span className="text-slate-400"> · {[...row.sqm].sort((x, y) => x - y).join(', ')} sqm</span>
              </span>
            ))}
          </div>
        )}
        <div className="rounded-xl border border-amber-300 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          <span>Units carry no bathroom count, so every new template gets <b>0 bathrooms</b> — fill those in afterwards. Types whose name does not say the bedroom count get 0 too.</span>
        </div>
        {!plan.types.length && <div className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No unit carries a type yet, so there is nothing to summarise.</div>}
        {plan.types.length > 0 && (
          <div className="max-h-[50vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 sticky top-0">
                <tr className="text-left text-slate-500 uppercase tracking-wide">
                  <th className="px-2.5 py-1.5 font-black">Type</th>
                  <th className="px-2.5 py-1.5 font-black text-right">Units</th>
                  <th className="px-2.5 py-1.5 font-black text-right">SQM</th>
                  <th className="px-2.5 py-1.5 font-black text-right">Standard price</th>
                  <th className="px-2.5 py-1.5 font-black text-right">Bed</th>
                  <th className="px-2.5 py-1.5 font-black">Notes</th>
                </tr>
              </thead>
              <tbody>
                {plan.types.map((t) => (
                  <tr key={t.name} className={cn('border-t border-slate-100', t.exists && 'text-slate-400')}>
                    <td className="px-2.5 py-1.5 font-bold text-slate-900">{t.name}{t.buildings.length > 0 && <span className="font-normal text-slate-400 ml-1.5">{t.buildings.join(' ')}</span>}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{t.units}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{t.sqm ?? '—'}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{t.standardPrice ? formatCurrency(t.standardPrice) : '—'}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{t.bedrooms ?? '?'}</td>
                    <td className="px-2.5 py-1.5 text-slate-500">{t.exists ? 'already a template — skipped' : warn(t).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-slate-400">
          {todo.length} to create · {plan.types.length - todo.length} already set up
          {plan.skipped.nonSellable > 0 && ` · ${plan.skipped.nonSellable} lobby unit${plan.skipped.nonSellable === 1 ? '' : 's'} skipped`}
          {plan.skipped.noType > 0 && ` · ${plan.skipped.noType} unit${plan.skipped.noType === 1 ? '' : 's'} with no type skipped`}
        </p>
      </div>
    </Modal>
  );
};

/**
 * ตารางสรุป ตึก × ชั้น × แบบห้อง
 *
 * คิดจากช่อง Type ของห้องจริง ไม่ใช่จากแม่แบบในตาราง Room Types — สองชุดนี้ไม่ได้ผูกกันด้วย id
 * มีแค่ชื่อที่บังเอิญตรงกัน แบบที่เพิ่งสร้างใหม่จึงยังไม่มีห้องไหนนับเข้ามาจนกว่าจะไปตั้ง Type ของห้อง
 *
 * ทำตารางแยกต่อตึก เพราะแต่ละตึกใช้แบบห้องคนละชุด ถ้ารวมเป็นตารางเดียวจะมีคอลัมน์ว่างเต็มไปหมด
 */
const TypeFloorMatrix: React.FC<{ cells: TypeFloorCell[] }> = ({ cells }) => {
  const [open, setOpen] = useState(false);

  const buildings = React.useMemo(() => {
    const byBuilding = new Map<string, TypeFloorCell[]>();
    for (const c of cells) {
      const list = byBuilding.get(c.building);
      if (list) list.push(c); else byBuilding.set(c.building, [c]);
    }
    return [...byBuilding.entries()].map(([building, list]) => {
      // คอลัมน์ = เฉพาะแบบที่ตึกนี้มีจริง เรียงตามจำนวนห้องมากไปน้อย
      const totals = new Map<string, number>();
      for (const c of list) totals.set(c.type, (totals.get(c.type) ?? 0) + c.units);
      const types = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
      const floors: { floor: string; byType: Map<string, TypeFloorCell>; units: number; available: number }[] = [];
      for (const c of list) {
        let row = floors.find((f) => f.floor === c.floor);
        if (!row) { row = { floor: c.floor, byType: new Map(), units: 0, available: 0 }; floors.push(row); }
        row.byType.set(c.type, c);
        row.units += c.units;
        row.available += c.available;
      }
      return { building, types, floors, units: floors.reduce((s, f) => s + f.units, 0), totals };
    });
  }, [cells]);

  if (!cells.length) return null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Table2 size={14} className="text-[#8a6d1d]" />
        <span className="text-xs font-black uppercase tracking-wide text-slate-700">Units by building · floor · type</span>
        <span className="text-[11px] text-slate-400 font-normal">
          {buildings.length} building{buildings.length === 1 ? '' : 's'} · {buildings.reduce((s, b) => s + b.floors.length, 0)} floors
        </span>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4">
          <p className="text-[11px] text-slate-500">
            Counted from the <b>Type</b> each unit carries, not from the templates above — the two are matched by name only.
            Each cell shows <b>units</b> and <span className="text-emerald-700 font-bold">available</span> in that building, floor and type.
          </p>
          {buildings.map((b) => (
            <div key={b.building} className="overflow-x-auto">
              <div className="text-xs font-black text-slate-900 mb-1">
                {b.building || '(no building)'} <span className="font-normal text-slate-400">· {b.units} units · {b.types.length} type{b.types.length === 1 ? '' : 's'}</span>
              </div>
              <table className="w-full text-[11px] border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-50">
                  <tr className="text-slate-500 uppercase tracking-wide">
                    <th className="px-2.5 py-1.5 text-left font-black">Floor</th>
                    {b.types.map((t) => <th key={t} className="px-2.5 py-1.5 text-right font-black">{t}</th>)}
                    <th className="px-2.5 py-1.5 text-right font-black">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {b.floors.map((f) => (
                    <tr key={f.floor} className="border-t border-slate-100">
                      <td className="px-2.5 py-1.5 font-bold text-slate-800">{f.floor || '—'}</td>
                      {b.types.map((t) => {
                        const c = f.byType.get(t);
                        return (
                          <td key={t} className="px-2.5 py-1.5 text-right tabular-nums">
                            {c ? <>{c.units}{c.available > 0 && <span className="text-emerald-700 font-bold"> ({c.available})</span>}</> : <span className="text-slate-300">—</span>}
                          </td>
                        );
                      })}
                      <td className="px-2.5 py-1.5 text-right tabular-nums font-bold">{f.units}{f.available > 0 && <span className="text-emerald-700"> ({f.available})</span>}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50 font-bold">
                    <td className="px-2.5 py-1.5 text-slate-700">All floors</td>
                    {b.types.map((t) => <td key={t} className="px-2.5 py-1.5 text-right tabular-nums">{b.totals.get(t) ?? 0}</td>)}
                    <td className="px-2.5 py-1.5 text-right tabular-nums">{b.units}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** ราคาแยกตามโควตาที่ห้องจริงใช้ — ป้ายและสีเดียวกับหน้ารายละเอียดห้องที่ลูกค้าเห็น */
const QUOTA_PRICES = [
  { key: 'priceTC' as const, label: 'TC', title: 'Thai Company', color: 'text-sky-700' },
  { key: 'priceFQ' as const, label: 'FQ', title: 'Foreign Quota', color: 'text-amber-600' },
  { key: 'priceTQ' as const, label: 'TQ', title: 'Thai Quota', color: 'text-purple-600' },
];

/**
 * ขนาดและราคาที่อ่านจาก **ห้องจริง** (ข้อมูลชุดเดียวกับหน้า Matrix) ไม่ใช่ค่าที่เก็บไว้ในแม่แบบ
 *
 * แม่แบบเก็บราคาเดียว (standardPrice) แต่ห้องจริงมีราคาแยกตามโควตา TC / FQ / TQ
 * ที่ลูกค้าเห็นตอนจองจริงคือราคาของห้อง ไม่ใช่ของแม่แบบ ตรงนี้จึงโชว์ทั้งสามค่าไว้เทียบ
 * ใช้ค่าที่พบบ่อยที่สุดในกลุ่ม ไม่ใช่ค่าเฉลี่ย — ค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง
 * ขีด (—) แปลว่าไม่มีห้องไหนกรอกค่านั้นไว้เลย คนละเรื่องกับ 0 ที่แปลว่าฟรี
 */
const ActualFromMatrix: React.FC<{ actual?: ActualFromUnits | null; templateSqm: number; templatePrice: number }> = ({ actual, templateSqm, templatePrice }) => {
  if (!actual) return null;
  const range = actual.sqmMin !== null && actual.sqmMax !== null && actual.sqmMin !== actual.sqmMax ? `${actual.sqmMin}–${actual.sqmMax}` : null;
  // เตือนเมื่อค่าที่ตั้งไว้ในแม่แบบไม่ตรงกับห้องจริง — ลูกค้าเห็นของห้องจริง
  const sqmDiffers = actual.sqm !== null && templateSqm > 0 && Math.abs(actual.sqm - templateSqm) > 0.5;
  const priceDiffers = actual.priceTC !== null && templatePrice > 0 && actual.priceTC !== templatePrice;
  return (
    <div className="mt-1.5 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1.5">
      <div className="text-[9px] font-black uppercase tracking-wide text-slate-400">From units (matrix)</div>
      <div className="text-[11px] text-slate-700 mt-0.5">
        {actual.sqm !== null ? <><b>{actual.sqm}</b> SQM</> : <span className="text-slate-400">no size on any unit</span>}
        {range && <span className="text-slate-400"> · range {range}</span>}
        {sqmDiffers && <span className="text-rose-600 font-bold"> · template says {templateSqm}</span>}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 text-[11px] tabular-nums">
        {QUOTA_PRICES.map((q) => (
          <span key={q.key} title={q.title}>
            <span className={cn('font-black', q.color)}>{q.label}</span>{' '}
            {actual[q.key] !== null ? formatCurrency(actual[q.key] as number) : <span className="text-slate-300">—</span>}
          </span>
        ))}
        {actual.price !== null && actual.priceTC === null && (
          <span title="ราคาตั้งต้นที่ไม่แยกโควตา"><span className="font-black text-slate-500">BASE</span> {formatCurrency(actual.price)}</span>
        )}
      </div>
      {priceDiffers && <div className="text-[10px] text-rose-600 font-bold mt-0.5">template price {formatCurrency(templatePrice)} differs from units</div>}
    </div>
  );
};
