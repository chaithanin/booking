import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, ChevronDown, ChevronRight, Layers, LayoutGrid, Plus, Trash2, Upload, Pencil, Map as MapIcon, Wand2, Eye, ImageOff, Copy } from 'lucide-react';
import { cn } from '../../lib/utils';
import { addFloors, copyFloorPlanFrom, createBuilding, deleteBuilding, deleteFloor, generateUnits, updateBuilding, updateFloor, uploadFloorLayout, uploadFloorPlan, type BuildingInfo, type FloorInfo, type ProjectDetail } from '../../services/projects';
import { LOGO_ACCEPT, PLAN_ACCEPT, preparePlanFile, readAsDataUrl, makeThumbnail } from '../../lib/image';
import { Field, FileDrop, Modal, StatusPill, btnDanger, btnGhost, btnPrimary, inputCls, useToast, Toast, CountRow } from './ui';

/**
 * Building & Floor Management
 *   ตึก → ชั้น → ห้อง: เพิ่มตึก (พร้อมสร้างชั้นอัตโนมัติ), เพิ่มช่วงชั้น, ตั้ง prefix/จำนวนห้องต่อชั้น แล้วให้ระบบสร้างเลขห้อง (0101…0112)
 *   หรือระบุเลขห้องเอง; อัปโหลดแปลนชั้นแล้วเปิด Floor Plan Editor
 */
export const ProjectStructure: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void; onOpenPlan: (planId: string, message?: string) => void }> = ({ project, canManage, onChanged, onOpenPlan }) => {
  const { toast, ok, err } = useToast();
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(project.buildings.slice(0, 1).map((b) => [b.id, true])));
  const [addBuilding, setAddBuilding] = useState(false);
  const [editBuilding, setEditBuilding] = useState<BuildingInfo | null>(null);
  const [addFloorsFor, setAddFloorsFor] = useState<BuildingInfo | null>(null);
  const [unitsFor, setUnitsFor] = useState<{ building: BuildingInfo; floor: FloorInfo } | null>(null);
  const [editFloor, setEditFloor] = useState<{ building: BuildingInfo; floor: FloorInfo } | null>(null);
  const [uploadingFloor, setUploadingFloor] = useState<string | null>(null);
  const [uploadingLayout, setUploadingLayout] = useState<string | null>(null);
  /** อัปโหลดเสร็จแล้วโชว์พรีวิวค้างไว้บนหน้านี้ ไม่เด้งเข้า editor เอง */
  const [preview, setPreview] = useState<{ planId: string; label: string; version: number; fileUrl: string; layout?: boolean } | null>(null);
  const [copyTo, setCopyTo] = useState<{ building: BuildingInfo; floor: FloorInfo } | null>(null);

  /** ชั้นที่มีแปลนอยู่แล้วในโครงการนี้ — ใช้เป็นต้นทางให้ชั้นที่ผังเหมือนกันคัดลอกไป */
  const planSources = useMemo(
    () => project.buildings.flatMap((b) => b.floors.filter((f) => f.plan).map((f) => ({ building: b, floor: f }))),
    [project.buildings],
  );

  const uploadPlan = async (floor: FloorInfo, file: File) => {
    setUploadingFloor(floor.id);
    try {
      const p = await preparePlanFile(file);
      const r = await uploadFloorPlan(floor.id, { file: p.file, source: p.source, width: p.width, height: p.height });
      onChanged();
      ok(`Floor ${floor.label}: plan v${r.version} uploaded${p.droppedSource ? ' · PDF ต้นฉบับใหญ่เกินไป เก็บเฉพาะรูปหน้าแรก' : ''}`);
      setPreview({ planId: r.id, label: floor.label, version: r.version, fileUrl: r.fileUrl });
    } catch (e) { err(e); } finally { setUploadingFloor(null); }
  };
  /**
   * Layout Reference ของชั้นนั้น (แบบห้องแต่ละไทป์) — คนละอย่างกับผังชั้น
   * เก็บเป็นรูปเดียวบนตัวชั้น ไม่ต้องทำเวอร์ชันและไม่มีพิกัดห้องผูกไว้
   */
  const uploadLayout = async (floor: FloorInfo, file: File) => {
    setUploadingLayout(floor.id);
    try {
      const p = await preparePlanFile(file);
      const r = await uploadFloorLayout(floor.id, p.file);
      onChanged();
      ok(`Floor ${floor.label}: layout reference uploaded`);
      setPreview({ planId: `layout-${floor.id}`, label: floor.label, version: 0, fileUrl: r.layoutUrl, layout: true });
    } catch (e) { err(e); } finally { setUploadingLayout(null); }
  };
  const clearLayout = async (floor: FloorInfo) => {
    if (!window.confirm(`Remove the layout reference of floor ${floor.label}? The booking page falls back to the building-wide image.`)) return;
    try { await uploadFloorLayout(floor.id, ''); ok(`Floor ${floor.label}: layout reference removed`); onChanged(); } catch (e) { err(e); }
  };
  const removeBuilding = async (b: BuildingInfo) => {
    const withRooms = b.units.total > 0;
    const msg = withRooms ? `Building "${b.name}" has ${b.units.total} units. Type DELETE UNITS to remove the building AND its units.` : `Delete building "${b.name}"?`;
    const answer = withRooms ? window.prompt(msg) : (window.confirm(msg) ? 'ok' : null);
    if (answer === null || (withRooms && answer !== 'DELETE UNITS')) return;
    try { const r = await deleteBuilding(b.id, withRooms); ok(`Building deleted${r.deletedRooms ? ` (${r.deletedRooms} units removed)` : ''}`); onChanged(); } catch (e) { err(e); }
  };
  const removeFloor = async (f: FloorInfo) => {
    const withRooms = f.units.total > 0;
    if (withRooms ? window.prompt(`Floor ${f.label} has ${f.units.total} units. Type DELETE UNITS to remove the floor AND its units.`) !== 'DELETE UNITS' : !window.confirm(`Delete floor ${f.label}?`)) return;
    try { const r = await deleteFloor(f.id, withRooms); ok(`Floor deleted${r.deletedRooms ? ` (${r.deletedRooms} units removed)` : ''}`); onChanged(); } catch (e) { err(e); }
  };

  return (
    <div className="space-y-3">
      <Toast toast={toast} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-sm font-bold text-slate-700">{project.buildings.length} building{project.buildings.length === 1 ? '' : 's'} · {project.buildings.reduce((s, b) => s + b.floors.length, 0)} floors · {project.units.total} units</div>
        {canManage && <button onClick={() => setAddBuilding(true)} className={cn(btnPrimary, 'ml-auto')}><Plus size={14} /> Add Building</button>}
      </div>
      {!project.buildings.length && <div className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No buildings yet. Add a building, then floors, then let the system generate the units.</div>}
      {project.buildings.map((b) => {
        const isOpen = open[b.id] ?? false;
        return (
          <div key={b.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 bg-slate-50/70">
              <button onClick={() => setOpen((o) => ({ ...o, [b.id]: !isOpen }))} className="p-1 rounded-lg hover:bg-white text-slate-500" aria-label={isOpen ? 'Collapse' : 'Expand'}>{isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
              {b.imageUrl ? <img src={b.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <div className="w-10 h-10 rounded-lg bg-white border flex items-center justify-center text-slate-400"><Building2 size={18} /></div>}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display font-black text-slate-900">{b.name === 'MAIN' ? 'Main building' : b.name}</span>
                  {b.code && <span className="text-[10px] font-bold text-slate-400 uppercase">{b.code}</span>}
                  {b.type && <span className="text-[10px] font-bold text-slate-400">· {b.type}</span>}
                  <StatusPill active={b.status === 'active'} small />
                  {b.planUrl && <span className="text-[10px] font-bold text-[#8a6d1d] inline-flex items-center gap-1"><MapIcon size={10} /> layout reference</span>}
                </div>
                <div className="text-[11px] text-slate-500">{b.floors.length} floors · {b.units.total} units · {b.unitsPerFloor ? `${b.unitsPerFloor} units/floor` : 'units per floor not set'}</div>
              </div>
              <div className="hidden md:block w-72"><CountRow units={b.units} compact /></div>
              {canManage && (
                <div className="flex items-center gap-1">
                  <button onClick={() => setAddFloorsFor(b)} className={btnGhost} title="Add floors"><Layers size={13} /> Floors</button>
                  <button onClick={() => setEditBuilding(b)} className={btnGhost} title="Edit building"><Pencil size={13} /></button>
                  <button onClick={() => removeBuilding(b)} className={cn(btnGhost, 'text-rose-600 border-rose-200 hover:border-rose-500')} title="Delete building"><Trash2 size={13} /></button>
                </div>
              )}
            </div>
            {isOpen && (
              <div className="divide-y divide-slate-100">
                {!b.floors.length && <div className="px-4 py-4 text-xs text-slate-500">No floors yet. {canManage && <button onClick={() => setAddFloorsFor(b)} className="font-bold text-[#8a6d1d] hover:underline">Add floors</button>}</div>}
                {b.floors.map((f) => (
                  <div key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-2 pl-14">
                    <div className="w-12 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-black text-sm" title={`Floor ${f.label}`}>{f.label.padStart(2, '0')}</div>
                    <div className="min-w-[160px]">
                      <div className="text-xs font-bold text-slate-800">Floor {f.label} <span className="text-slate-400 font-normal">· prefix <code className="bg-slate-100 px-1 rounded">{f.prefix || '—'}</code> · {f.unitsCount || 0} planned</span></div>
                      <div className="text-[11px] text-slate-500">{f.units.total} units in system{f.plan ? ` · plan v${f.plan.version} (${f.plan.shapesCount}/${f.units.total} mapped)` : ' · no floor plan'}{f.layoutUrl ? ' · layout reference set' : ''}</div>
                    </div>
                    <div className="hidden lg:block w-64"><CountRow units={f.units} compact /></div>
                    <div className="flex items-center gap-1 ml-auto">
                      {canManage && <button onClick={() => setUnitsFor({ building: b, floor: f })} className={btnGhost} title="Generate units for this floor"><Wand2 size={13} /> Units</button>}
                      {f.plan
                        ? <>
                            <button onClick={() => setPreview({ planId: f.plan!.id, label: f.label, version: f.plan!.version, fileUrl: f.plan!.fileUrl })} className={btnGhost} title="Preview the plan image"><Eye size={13} /></button>
                            <button onClick={() => onOpenPlan(f.plan!.id)} className={cn(btnGhost, 'border-[#c9a84c] text-[#8a6d1d]')} title="Open floor plan editor"><MapIcon size={13} /> Floor Plan</button>
                          </>
                        : canManage && (
                          <>
                            <label className={cn(btnGhost, 'cursor-pointer')} title="Upload floor plan (PNG/JPG/WebP/PDF)">
                              <Upload size={13} /> {uploadingFloor === f.id ? 'Uploading…' : 'Upload plan'}
                              <input type="file" accept={PLAN_ACCEPT} className="hidden" disabled={!!uploadingFloor} onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadPlan(f, file); e.target.value = ''; }} />
                            </label>
                            {planSources.length > 0 && (
                              <button onClick={() => setCopyTo({ building: b, floor: f })} className={btnGhost} title="Use the same plan as another floor (copies the image and unit areas)">
                                <Copy size={13} /> Same as…
                              </button>
                            )}
                          </>
                        )}
                      {/* Layout Reference = แบบห้องแต่ละไทป์ของชั้นนั้น (ROOM LAYOUT PLAN) คนละแผ่นกับผังชั้น */}
                      {canManage && (f.layoutUrl
                        ? <>
                            <button onClick={() => setPreview({ planId: `layout-${f.id}`, label: f.label, version: 0, fileUrl: f.layoutUrl, layout: true })} className={cn(btnGhost, 'border-[#c9a84c] text-[#8a6d1d]')} title="Preview the layout reference (room layout plan)"><LayoutGrid size={13} /> Layout</button>
                            <button onClick={() => clearLayout(f)} className={btnGhost} title="Remove the layout reference of this floor"><Trash2 size={13} /></button>
                          </>
                        : <label className={cn(btnGhost, 'cursor-pointer')} title="Upload the room layout plan shown under the floor plan on the booking page">
                            <LayoutGrid size={13} /> {uploadingLayout === f.id ? 'Uploading…' : 'Layout'}
                            <input type="file" accept={PLAN_ACCEPT} className="hidden" disabled={!!uploadingLayout} onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadLayout(f, file); e.target.value = ''; }} />
                          </label>
                      )}
                      {canManage && <button onClick={() => setEditFloor({ building: b, floor: f })} className={btnGhost} title="Edit floor"><Pencil size={13} /></button>}
                      {canManage && <button onClick={() => removeFloor(f)} className={cn(btnGhost, 'text-rose-600 border-rose-200 hover:border-rose-500')} title="Delete floor"><Trash2 size={13} /></button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {addBuilding && <BuildingModal projectId={project.id} onClose={() => setAddBuilding(false)} onDone={(m) => { ok(m); setAddBuilding(false); onChanged(); }} onError={err} />}
      {editBuilding && <BuildingModal projectId={project.id} building={editBuilding} onClose={() => setEditBuilding(null)} onDone={(m) => { ok(m); setEditBuilding(null); onChanged(); }} onError={err} />}
      {addFloorsFor && <FloorsModal building={addFloorsFor} onClose={() => setAddFloorsFor(null)} onDone={(m) => { ok(m); setAddFloorsFor(null); onChanged(); }} onError={err} />}
      {editFloor && <FloorEditModal floor={editFloor.floor} onClose={() => setEditFloor(null)} onDone={(m) => { ok(m); setEditFloor(null); onChanged(); }} onError={err} />}
      {unitsFor && <UnitsModal project={project} building={unitsFor.building} floor={unitsFor.floor} onClose={() => setUnitsFor(null)} onDone={(m) => { ok(m); setUnitsFor(null); onChanged(); }} onError={err} />}
      {copyTo && (
        <CopyPlanModal
          target={copyTo}
          sources={planSources.filter((s) => s.floor.id !== copyTo.floor.id)}
          onClose={() => setCopyTo(null)}
          onDone={(msg, planId, label, version, fileUrl) => { ok(msg); setCopyTo(null); onChanged(); setPreview({ planId, label, version, fileUrl }); }}
          onError={err}
        />
      )}
      {preview && (
        <PlanPreview
          {...preview}
          onClose={() => setPreview(null)}
          onEdit={() => { const id = preview.planId; setPreview(null); onOpenPlan(id); }}
        />
      )}
    </div>
  );
};

/**
 * เลือกชั้นต้นทางเพื่อคัดลอกแปลนมา — สำหรับชั้นที่ผังเหมือนกัน (LOVEIT ตึก A ชั้น 3–8)
 *
 * คัดลอกทั้งรูปและกรอบห้อง แล้วเซิร์ฟเวอร์แปลงเลขห้องให้ตรงชั้นปลายทาง
 * (A301 → A401) โดยจับคู่ตามตำแหน่งในรายการเลขห้องที่เรียงแล้ว ไม่ได้แกะเลขชั้นออกจากรหัส
 */
const CopyPlanModal: React.FC<{
  target: { building: BuildingInfo; floor: FloorInfo };
  sources: { building: BuildingInfo; floor: FloorInfo }[];
  onClose: () => void;
  onDone: (msg: string, planId: string, label: string, version: number, fileUrl: string) => void;
  onError: (e: unknown) => void;
}> = ({ target, sources, onClose, onDone, onError }) => {
  // ชั้นในตึกเดียวกันขึ้นก่อน เพราะผังเหมือนกันแน่กว่าข้ามตึก
  const ordered = useMemo(() => {
    const same = sources.filter((s) => s.building.id === target.building.id);
    const other = sources.filter((s) => s.building.id !== target.building.id);
    return [...same, ...other];
  }, [sources, target.building.id]);
  const [from, setFrom] = useState(ordered[0]?.floor.id ?? '');
  const [busy, setBusy] = useState(false);
  const picked = ordered.find((s) => s.floor.id === from);

  const submit = async () => {
    if (!from) return;
    setBusy(true);
    try {
      const r = await copyFloorPlanFrom(target.floor.id, from);
      const note = r.unmapped.length ? ` · ${r.unmapped.length} areas left unassigned` : '';
      onDone(
        `Floor ${target.floor.label}: copied plan from floor ${r.from.label} · ${r.mapped}/${r.shapes} unit areas mapped${note}`,
        r.data.id, target.floor.label, r.data.version, r.data.fileUrl,
      );
    } catch (e) { onError(e); } finally { setBusy(false); }
  };

  return (
    <Modal
      title={`Floor ${target.floor.label} · use the same plan as…`}
      onClose={onClose}
      footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !from} className={btnPrimary}><Copy size={14} /> {busy ? 'Copying…' : 'Copy plan'}</button></>}
    >
      <Field label="Copy the plan from this floor" required>
        <select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)}>
          {ordered.map((s) => (
            <option key={s.floor.id} value={s.floor.id}>
              {s.building.name} · Floor {s.floor.label} (plan v{s.floor.plan?.version} · {s.floor.plan?.shapesCount ?? 0} unit areas)
            </option>
          ))}
        </select>
      </Field>
      <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
        <p>คัดลอก<b>รูปแปลนและกรอบห้องทั้งหมด</b> แล้วเปลี่ยนเลขห้องให้เป็นของชั้น {target.floor.label} ให้เอง</p>
        <p>
          ชั้น {target.floor.label} มี <b>{target.floor.units.total} ห้อง</b>
          {picked ? <> · ชั้นต้นทางมีกรอบห้อง <b>{picked.floor.plan?.shapesCount ?? 0} กรอบ</b></> : null}
          {picked && (picked.floor.plan?.shapesCount ?? 0) > target.floor.units.total
            ? ' — กรอบที่เกินจำนวนห้องจะถูกปล่อยว่างไว้ให้ไปผูกเองใน editor'
            : ''}
        </p>
        <p className="text-slate-500">เป็นการ<b>คัดลอก</b> ไม่ใช่ลิงก์ — แก้แปลนชั้นนี้ทีหลังได้อิสระ ไม่กระทบชั้นต้นทาง</p>
      </div>
    </Modal>
  );
};

/**
 * พรีวิวแปลนชั้นแบบป๊อปอัป — อัปโหลดเสร็จแล้วเห็นรูปทันทีบนหน้าเดิม ไม่เด้งเข้า editor เอง
 *
 * มี onError ของ <img> ด้วย เพราะเดิมถ้า URL โหลดไม่ขึ้น (เช่น bucket ไม่ได้เปิดอ่านสาธารณะ
 * หรือไฟล์ถูกลบ) พื้นที่รูปจะว่างเปล่าเงียบๆ ไม่มีอะไรบอกว่าทำไม — หาสาเหตุไม่ได้เลย
 */
const PlanPreview: React.FC<{
  label: string; version: number; fileUrl: string; layout?: boolean; onClose: () => void; onEdit: () => void;
}> = ({ label, version, fileUrl, layout = false, onClose, onEdit }) => {
  const [broken, setBroken] = useState(false);
  const where = (() => {
    if (fileUrl.startsWith('data:')) return 'ฝังในฐานข้อมูล (ยังไม่ได้ตั้ง GCS_BUCKET)';
    try { return new URL(fileUrl, window.location.origin).host; } catch { return fileUrl.slice(0, 60); }
  })();

  return (
    <Modal
      title={layout ? `Floor ${label} · layout reference` : `Floor ${label} · plan v${version}`}
      width="max-w-4xl"
      onClose={onClose}
      footer={layout
        ? <button onClick={onClose} className={btnPrimary}>Close</button>
        : <><button onClick={onClose} className={btnGhost}>Close</button><button onClick={onEdit} className={btnPrimary}><MapIcon size={14} /> Open editor to map units</button></>}
    >
      {broken ? (
        <div className="rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/60 p-8 text-center">
          <ImageOff size={28} className="mx-auto text-rose-400" />
          <p className="mt-2 text-sm font-bold text-rose-800">อัปโหลดสำเร็จ แต่เบราว์เซอร์โหลดรูปไม่ขึ้น</p>
          <p className="mt-1 text-xs text-rose-700/80">
            ไฟล์ถูกบันทึกแล้ว แต่ที่อยู่รูปเปิดไม่ได้ — มักเป็นเพราะ bucket ไม่ได้เปิดอ่านสาธารณะ
            (ต้องมี <span className="font-mono">allUsers:objectViewer</span>) หรือไฟล์ถูกลบไปแล้ว
          </p>
          <p className="mt-2 text-[11px] font-mono text-rose-600 break-all">{where}</p>
        </div>
      ) : (
        <img
          src={fileUrl}
          alt={`Floor ${label} plan`}
          className="w-full h-auto rounded-xl border border-slate-200 bg-white"
          onError={() => setBroken(true)}
        />
      )}
      <p className="text-[11px] text-slate-500 mt-2">
        {layout
          ? 'รูปนี้ขึ้นใต้หัวข้อ Layout Reference ในหน้าจอง เฉพาะชั้นนี้ — ไม่มีพิกัดห้องผูกไว้ จึงไม่ต้องเข้า editor'
          : 'แปลนถูกบันทึกแล้ว ขั้นต่อไปคือเข้า editor เพื่อลากกรอบผูกกับเลขห้อง ทำตอนไหนก็ได้'}
      </p>
    </Modal>
  );
};

const BuildingModal: React.FC<{ projectId: string; building?: BuildingInfo; onClose: () => void; onDone: (msg: string) => void; onError: (e: unknown) => void }> = ({ projectId, building, onClose, onDone, onError }) => {
  const [form, setForm] = useState({ name: building?.name ?? '', code: building?.code ?? '', type: building?.type ?? '', floorsCount: building?.floorsCount ?? 8, unitsPerFloor: building?.unitsPerFloor ?? 12, status: building?.status ?? 'active', createFloors: !building });
  const [image, setImage] = useState<string | undefined>(building?.imageUrl || undefined);
  const [plan, setPlan] = useState<string | undefined>(building?.planUrl || undefined);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async () => {
    setBusy(true);
    try {
      const body = { ...form, ...(image !== (building?.imageUrl || undefined) ? { image: image ?? '' } : {}), ...(plan !== (building?.planUrl || undefined) ? { plan: plan ?? '' } : {}) };
      if (building) { await updateBuilding(building.id, body); onDone(`Building "${form.name}" updated`); }
      else { const r = await createBuilding(projectId, body); onDone(`Building "${form.name}" created${r.floorsCreated ? ` with ${r.floorsCreated} floors` : ''}`); }
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={building ? `Edit building · ${building.name}` : 'Add Building'} onClose={onClose} footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !form.name.trim()} className={btnPrimary}>{busy ? 'Saving…' : building ? 'Save' : 'Create building'}</button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Building Name" required><input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Building A" /></Field>
        <Field label="Building Code"><input className={inputCls} value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="A" /></Field>
        <Field label="Building Type"><input className={inputCls} value={form.type} onChange={(e) => set('type', e.target.value)} placeholder="High-rise / Low-rise / Villa cluster" list="building-types" /><datalist id="building-types"><option>High-rise</option><option>Low-rise</option><option>Villa cluster</option><option>Tower</option></datalist></Field>
        <Field label="Status"><select className={inputCls} value={form.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
        <Field label="Number of floors" hint={building ? 'Add or remove floors from the building list' : 'Floors 1..N are created automatically'}><input type="number" min={0} max={300} className={inputCls} value={form.floorsCount} onChange={(e) => set('floorsCount', Number(e.target.value))} /></Field>
        <Field label="Units per floor" hint="Default when generating units"><input type="number" min={0} max={500} className={inputCls} value={form.unitsPerFloor} onChange={(e) => set('unitsPerFloor', Number(e.target.value))} /></Field>
        {!building && <label className="sm:col-span-2 flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={form.createFloors} onChange={(e) => set('createFloors', e.target.checked)} /> Create floors 1–{form.floorsCount || 0} now</label>}
        <Field label="Building image"><FileDrop accept={LOGO_ACCEPT} label="Upload building photo" hint="PNG · JPG · WebP" preview={image} onFile={async (f) => setImage(await makeThumbnail(await readAsDataUrl(f), 1200, f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'))} onClear={() => setImage(undefined)} /></Field>
        <Field label="Layout Reference (room layout plan)" hint="แบบห้องแต่ละไทป์ของทั้งตึก — ขึ้นใต้ผังชั้นในหน้าจอง ใช้ได้ทุกชั้นของตึกนี้"><FileDrop accept={PLAN_ACCEPT} label="Upload room layout plan" hint="PNG · JPG · WebP · PDF" preview={plan} onFile={async (f) => setPlan((await preparePlanFile(f)).file)} onClear={() => setPlan(undefined)} /></Field>
      </div>
    </Modal>
  );
};

const FloorsModal: React.FC<{ building: BuildingInfo; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ building, onClose, onDone, onError }) => {
  const maxExisting = building.floors.reduce((m, f) => Math.max(m, f.number), 0);
  const [from, setFrom] = useState(maxExisting + 1);
  const [to, setTo] = useState(Math.max(maxExisting + 1, building.floorsCount || maxExisting + 1));
  const [unitsCount, setUnitsCount] = useState(building.unitsPerFloor || 0);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { const r = await addFloors(building.id, { from, to, unitsCount }); onDone(`Added ${r.created ?? 0} floor(s)${r.skipped ? `, ${r.skipped} already existed` : ''}`); } catch (e) { onError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Add floors · ${building.name}`} onClose={onClose} width="max-w-md" footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || to < from} className={btnPrimary}>{busy ? 'Adding…' : `Add floors ${from}–${to}`}</button></>}>
      <div className="grid grid-cols-3 gap-3">
        <Field label="From floor"><input type="number" className={inputCls} value={from} onChange={(e) => setFrom(Number(e.target.value))} /></Field>
        <Field label="To floor"><input type="number" className={inputCls} value={to} onChange={(e) => setTo(Number(e.target.value))} /></Field>
        <Field label="Units / floor"><input type="number" min={0} className={inputCls} value={unitsCount} onChange={(e) => setUnitsCount(Number(e.target.value))} /></Field>
      </div>
      <p className="text-[11px] text-slate-500 mt-3">Each floor gets a unit prefix equal to its number (01, 02, … 30). Change it per floor later if the project numbers units differently.</p>
    </Modal>
  );
};

const FloorEditModal: React.FC<{ floor: FloorInfo; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ floor, onClose, onDone, onError }) => {
  const [form, setForm] = useState({ number: floor.number, label: floor.label, prefix: floor.prefix, unitsCount: floor.unitsCount });
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); try { await updateFloor(floor.id, form); onDone(`Floor ${form.label} updated`); } catch (e) { onError(e); } finally { setBusy(false); } };
  return (
    <Modal title={`Edit floor ${floor.label}`} onClose={onClose} width="max-w-md" footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy} className={btnPrimary}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Floor number"><input type="number" className={inputCls} value={form.number} onChange={(e) => setForm({ ...form, number: Number(e.target.value) })} /></Field>
        <Field label="Label" hint="Value stored on each unit (Room.Floor)"><input className={inputCls} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
        <Field label="Unit prefix" hint="01 → 0101, 0102 …"><input className={inputCls} value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} /></Field>
        <Field label="Units on floor"><input type="number" min={0} className={inputCls} value={form.unitsCount} onChange={(e) => setForm({ ...form, unitsCount: Number(e.target.value) })} /></Field>
      </div>
      {form.label !== floor.label && <p className="text-[11px] text-amber-700 mt-3">Renaming the label moves all units on this floor to the new label.</p>}
    </Modal>
  );
};

const UnitsModal: React.FC<{ project: ProjectDetail; building: BuildingInfo; floor: FloorInfo; onClose: () => void; onDone: (m: string) => void; onError: (e: unknown) => void }> = ({ project, building, floor, onClose, onDone, onError }) => {
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [form, setForm] = useState({ prefix: floor.prefix || String(floor.number).padStart(2, '0'), units: floor.unitsCount || building.unitsPerFloor || 12, start: 1, pad: 2, separator: '', roomTypeId: '', quota: '' });
  const [manual, setManual] = useState('');
  const [preview, setPreview] = useState<{ codes: string[]; create: string[]; skipped: number; warning?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const body = () => ({ ...(mode === 'manual' ? { codes: manual.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean) } : { prefix: form.prefix, units: form.units, start: form.start, pad: form.pad, separator: form.separator }), roomTypeId: form.roomTypeId || undefined, quota: form.quota || undefined });
  const run = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const r = await generateUnits(floor.id, { ...body(), dryRun });
      if (dryRun) setPreview({ codes: r.codes ?? [], create: r.create ?? [], skipped: r.skipped, warning: r.warning });
      else onDone(`Created ${r.created ?? 0} unit(s) on floor ${floor.label}${r.skipped ? `, ${r.skipped} already existed` : ''}`);
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  const localPreview = mode === 'auto' ? Array.from({ length: Math.min(form.units, 500) }, (_, i) => `${form.prefix.toUpperCase()}${form.separator}${String(form.start + i).padStart(form.pad, '0')}`) : manual.split(/[\s,;]+/).filter(Boolean);
  return (
    <Modal title={`Generate units · ${building.name === 'MAIN' ? '' : `${building.name} · `}Floor ${floor.label}`} onClose={onClose} footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={() => run(true)} disabled={busy} className={btnGhost}>Check</button><button onClick={() => run(false)} disabled={busy || !localPreview.length} className={btnPrimary}>{busy ? 'Working…' : `Create ${preview ? preview.create.length : localPreview.length} units`}</button></>}>
      <div className="flex gap-2 mb-3">
        <button onClick={() => setMode('auto')} className={cn(btnGhost, mode === 'auto' && 'bg-slate-900 text-white border-slate-900')}>Auto-number</button>
        <button onClick={() => setMode('manual')} className={cn(btnGhost, mode === 'manual' && 'bg-slate-900 text-white border-slate-900')}>Enter unit numbers</button>
      </div>
      {mode === 'auto' ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Field label="Room prefix"><input className={inputCls} value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} /></Field>
          <Field label="Units"><input type="number" min={1} max={500} className={inputCls} value={form.units} onChange={(e) => setForm({ ...form, units: Number(e.target.value) })} /></Field>
          <Field label="Start at"><input type="number" min={0} className={inputCls} value={form.start} onChange={(e) => setForm({ ...form, start: Number(e.target.value) })} /></Field>
          <Field label="Digits"><input type="number" min={0} max={6} className={inputCls} value={form.pad} onChange={(e) => setForm({ ...form, pad: Number(e.target.value) })} /></Field>
          <Field label="Separator"><input className={inputCls} value={form.separator} maxLength={3} onChange={(e) => setForm({ ...form, separator: e.target.value })} placeholder="none" /></Field>
        </div>
      ) : (
        <Field label="Unit numbers" hint="Separate with spaces, commas or new lines"><textarea className={cn(inputCls, 'h-28 font-mono')} value={manual} onChange={(e) => setManual(e.target.value)} placeholder={'1201 1202 1203\n1204, 1205'} /></Field>
      )}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <Field label="Room template" hint="Fills type, size and standard price"><select className={inputCls} value={form.roomTypeId} onChange={(e) => setForm({ ...form, roomTypeId: e.target.value })}><option value="">— none —</option>{project.roomTypes.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.sqm} sqm · {t.standardPrice.toLocaleString()}</option>)}</select></Field>
        <Field label="Quota"><select className={inputCls} value={form.quota} onChange={(e) => setForm({ ...form, quota: e.target.value })}><option value="">— none —</option><option value="TC">TC</option><option value="TQ">TQ</option><option value="FQ">FQ</option></select></Field>
      </div>
      {/* เตือนเมื่อรหัสที่จะสร้างหน้าตาไม่เหมือนห้องที่ชั้นนี้มีอยู่แล้ว — มักเป็นเพราะตั้ง prefix ผิด */}
      {preview?.warning && (
        <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 flex items-start gap-2">
          <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
          <span className="text-[11px] font-bold text-rose-800">{preview.warning}</span>
        </div>
      )}
      <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
        <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Preview {preview ? `· ${preview.create.length} new, ${preview.skipped} already exist` : ''}</div>
        <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
          {(preview ? preview.codes : localPreview).slice(0, 300).map((c) => <span key={c} className={cn('px-1.5 py-0.5 rounded font-mono text-[11px] border', preview && !preview.create.includes(c) ? 'bg-slate-200 text-slate-500 border-slate-300 line-through' : 'bg-white border-slate-200')}>{c}</span>)}
          {!localPreview.length && <span className="text-xs text-slate-400">Nothing to create</span>}
        </div>
      </div>
    </Modal>
  );
};
