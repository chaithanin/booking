import React, { useState } from 'react';
import { Copy, Save, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { cloneProject, deleteProject, updateProject, type ProjectDetail, type ProjectSettings } from '../../services/projects';
import { makeThumbnail, readAsDataUrl, LOGO_MIMES } from '../../lib/image';
import { Field, FileDrop, Modal, btnDanger, btnGhost, btnPrimary, inputCls, useToast, Toast } from './ui';

export const PROJECT_TYPES = ['Condo', 'Villa', 'Hotel', 'Apartment'] as const;

const SETTING_FLAGS: { key: keyof ProjectSettings; label: string }[] = [
  { key: 'enableBooking', label: 'Enable Booking' }, { key: 'enableHolding', label: 'Enable Holding' }, { key: 'enableReservation', label: 'Enable Reservation' },
  { key: 'enableQuotation', label: 'Enable Quotation' }, { key: 'enableAgency', label: 'Enable Agency' }, { key: 'enableFloorPlan', label: 'Enable Floor Plan' },
  { key: 'enableRoomMatrix', label: 'Enable Room Matrix' }, { key: 'enablePayment', label: 'Enable Payment' },
];

/** Project Information + Logo + Project-level Settings + Clone + Delete */
export const ProjectSettingsPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void; onDeleted: () => void; onCloned: (id: string, message: string) => void }> = ({ project, canManage, onChanged, onDeleted, onCloned }) => {
  const { toast, ok, err } = useToast();
  const [info, setInfo] = useState({ name: project.name, code: project.code, type: project.type, developer: project.developer, location: project.location, address: project.address, description: project.description, status: project.status });
  const [logo, setLogo] = useState<{ full: string; thumb: string } | null | undefined>(undefined); // undefined = ไม่เปลี่ยน, null = ลบ
  const [settings, setSettings] = useState<ProjectSettings>(project.settings);
  const [busy, setBusy] = useState(false);
  const [showClone, setShowClone] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const dirtyInfo = JSON.stringify(info) !== JSON.stringify({ name: project.name, code: project.code, type: project.type, developer: project.developer, location: project.location, address: project.address, description: project.description, status: project.status }) || logo !== undefined;
  const dirtySettings = JSON.stringify(settings) !== JSON.stringify(project.settings);

  const onLogo = async (file: File) => {
    if (!LOGO_MIMES.includes(file.type)) return err(new Error('Logo must be PNG, JPG, SVG or WebP'));
    try {
      const full = await readAsDataUrl(file);
      const thumb = await makeThumbnail(full, 256); // ระบบสร้าง thumbnail ให้เอง
      setLogo({ full: file.type === 'image/svg+xml' ? full : await makeThumbnail(full, 1024), thumb });
    } catch (e) { err(e); }
  };
  const saveInfo = async () => {
    setBusy(true);
    try {
      await updateProject(project.id, { ...info, ...(logo === null ? { logo: '', logoThumb: '' } : logo ? { logo: logo.full, logoThumb: logo.thumb } : {}) });
      ok('Project information saved'); setLogo(undefined); onChanged();
    } catch (e) { err(e); } finally { setBusy(false); }
  };
  const saveSettings = async () => {
    setBusy(true);
    try { await updateProject(project.id, { settings }); ok('Project settings saved'); onChanged(); } catch (e) { err(e); } finally { setBusy(false); }
  };
  const logoPreview = logo === null ? undefined : logo ? logo.thumb : project.logoThumbUrl || project.logoUrl || undefined;
  return (
    <div className="space-y-4">
      <Toast toast={toast} />
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between mb-3"><h3 className="font-display font-black text-slate-900">Project Information</h3>{canManage && <button onClick={saveInfo} disabled={busy || !dirtyInfo || !info.name.trim() || !info.code.trim()} className={btnPrimary}><Save size={13} /> Save</button>}</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="Project Name" required><input className={inputCls} value={info.name} disabled={!canManage} onChange={(e) => setInfo({ ...info, name: e.target.value })} /></Field>
          <Field label="Project Code" required hint="Letters, numbers, - and _"><input className={inputCls} value={info.code} disabled={!canManage} onChange={(e) => setInfo({ ...info, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="Project Type"><select className={inputCls} value={info.type} disabled={!canManage} onChange={(e) => setInfo({ ...info, type: e.target.value })}>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Developer"><input className={inputCls} value={info.developer} disabled={!canManage} onChange={(e) => setInfo({ ...info, developer: e.target.value })} /></Field>
          <Field label="Location"><input className={inputCls} value={info.location} disabled={!canManage} onChange={(e) => setInfo({ ...info, location: e.target.value })} placeholder="Jomtien, Pattaya" /></Field>
          <Field label="Project Status"><div className="flex gap-3 pt-2 text-sm font-bold">{(['active', 'inactive'] as const).map((s) => <label key={s} className="flex items-center gap-1.5"><input type="radio" disabled={!canManage} checked={info.status === s} onChange={() => setInfo({ ...info, status: s })} /> {s === 'active' ? 'Active' : 'Inactive'}</label>)}</div></Field>
          <Field label="Address" className="md:col-span-2"><input className={inputCls} value={info.address} disabled={!canManage} onChange={(e) => setInfo({ ...info, address: e.target.value })} /></Field>
          <Field label="Project Logo" hint="PNG · JPG · SVG · WebP — thumbnail is generated automatically">
            <FileDrop accept={LOGO_MIMES.join(',')} label="Upload Project Logo" preview={logoPreview} onFile={onLogo} onClear={canManage ? () => setLogo(null) : undefined} previewClass="object-contain" />
          </Field>
          <Field label="Description" className="md:col-span-3"><textarea className={cn(inputCls, 'h-20')} value={info.description} disabled={!canManage} onChange={(e) => setInfo({ ...info, description: e.target.value })} /></Field>
        </div>
        {info.name !== project.name && <p className="text-[11px] text-amber-700 mt-2">Renaming moves all {project.units.total} units and their history to the new project name.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between mb-3"><h3 className="font-display font-black text-slate-900">Project Settings</h3>{canManage && <button onClick={saveSettings} disabled={busy || !dirtySettings} className={btnPrimary}><Save size={13} /> Save settings</button>}</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {SETTING_FLAGS.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-xs font-bold text-slate-700 rounded-xl border border-slate-200 px-3 py-2">
              <input type="checkbox" disabled={!canManage} checked={!!settings[f.key]} onChange={(e) => setSettings({ ...settings, [f.key]: e.target.checked })} /> {f.label}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3 mt-3 max-w-lg">
          <Field label="Currency"><input className={inputCls} value={settings.currency} maxLength={3} disabled={!canManage} onChange={(e) => setSettings({ ...settings, currency: e.target.value.toUpperCase() })} /></Field>
          <Field label="Default Tax %"><input type="number" min={0} max={100} step="0.5" className={inputCls} value={settings.taxPercent} disabled={!canManage} onChange={(e) => setSettings({ ...settings, taxPercent: Number(e.target.value) })} /></Field>
          <Field label="Quotation validity (days)"><input type="number" min={1} max={365} className={inputCls} value={settings.quotationValidityDays} disabled={!canManage} onChange={(e) => setSettings({ ...settings, quotationValidityDays: Number(e.target.value) })} /></Field>
        </div>
      </section>

      {canManage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-display font-black text-slate-900 mb-1">Clone project structure</h3>
          <p className="text-xs text-slate-500 mb-3">Copies buildings, floors, room types, floor plans and unit layout into a new project. Bookings, customers, payments and sold status are never copied.</p>
          <button onClick={() => setShowClone(true)} className={btnGhost}><Copy size={13} /> Clone "{project.name}"</button>
        </section>
      )}
      {canManage && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
          <h3 className="font-display font-black text-rose-700 mb-1">Danger zone</h3>
          <p className="text-xs text-slate-600 mb-3">Deleting removes the project, its buildings, floors, floor plans and room types. Units ({project.units.total}) are only deleted when you explicitly choose to.</p>
          <button onClick={() => setShowDelete(true)} className={btnDanger}><Trash2 size={13} /> Delete project</button>
        </section>
      )}
      {showClone && <CloneModal project={project} onClose={() => setShowClone(false)} onDone={(id, msg) => { setShowClone(false); onCloned(id, msg); /* toast แสดงที่หน้าแม่ เพราะแผงนี้จะถูกเปลี่ยนไปโครงการใหม่ */ }} onError={err} />}
      {showDelete && <DeleteModal project={project} onClose={() => setShowDelete(false)} onDone={(msg) => { ok(msg); setShowDelete(false); onDeleted(); }} onError={err} />}
    </div>
  );
};

const CloneModal: React.FC<{ project: ProjectDetail; onClose: () => void; onDone: (id: string, msg: string) => void; onError: (e: unknown) => void }> = ({ project, onClose, onDone, onError }) => {
  const [form, setForm] = useState({ name: `${project.name} B`, code: `${project.code}-B`, copyUnits: true, copyFloorPlans: true, copyRoomTypes: true });
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); try { const r = await cloneProject(project.id, form); onDone(r.data.id, `Cloned to "${r.data.name}"${r.units ? ` with ${r.units} units` : ''}`); } catch (e) { onError(e); } finally { setBusy(false); } };
  return (
    <Modal title={`Clone ${project.name}`} onClose={onClose} width="max-w-md" footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !form.name.trim() || !form.code.trim()} className={btnPrimary}>{busy ? 'Cloning…' : 'Clone project'}</button></>}>
      <div className="space-y-3">
        <Field label="New project name" required><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="New project code" required><input className={inputCls} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field>
        <div className="space-y-1 text-xs font-bold text-slate-700">
          <label className="flex items-center gap-2"><input type="checkbox" checked disabled /> Buildings &amp; floors</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.copyRoomTypes} onChange={(e) => setForm({ ...form, copyRoomTypes: e.target.checked })} /> Room types</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.copyFloorPlans} onChange={(e) => setForm({ ...form, copyFloorPlans: e.target.checked })} /> Floor plans with unit areas</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.copyUnits} onChange={(e) => setForm({ ...form, copyUnits: e.target.checked })} /> Unit layout ({project.units.total} units, all set to Available)</label>
          <p className="text-[11px] text-slate-400 font-normal pt-1">Not copied: bookings, customers, payments, sold status.</p>
        </div>
      </div>
    </Modal>
  );
};

const DeleteModal: React.FC<{ project: ProjectDetail; onClose: () => void; onDone: (msg: string) => void; onError: (e: unknown) => void }> = ({ project, onClose, onDone, onError }) => {
  const [confirm, setConfirm] = useState('');
  const [deleteRooms, setDeleteRooms] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); try { const r = await deleteProject(project.id, confirm, deleteRooms); onDone(`Project deleted${r.deletedRooms ? ` with ${r.deletedRooms} units` : ''}`); } catch (e) { onError(e); } finally { setBusy(false); } };
  return (
    <Modal title="Delete project" onClose={onClose} width="max-w-md" footer={<><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || confirm.trim().toLowerCase() !== project.name.toLowerCase() || (project.units.total > 0 && !deleteRooms)} className={btnDanger}>{busy ? 'Deleting…' : 'Delete permanently'}</button></>}>
      <p className="text-sm text-slate-700">Type <b>{project.name}</b> to confirm.</p>
      <input className={cn(inputCls, 'mt-2')} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={project.name} />
      {project.units.total > 0 && <label className="flex items-center gap-2 text-xs font-bold text-rose-700 mt-3"><input type="checkbox" checked={deleteRooms} onChange={(e) => setDeleteRooms(e.target.checked)} /> Also delete all {project.units.total} units and their booking history</label>}
    </Modal>
  );
};
