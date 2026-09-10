import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { createBuilding, createProject, type ProjectSummary } from '../../services/projects';
import { LOGO_MIMES, makeThumbnail, readAsDataUrl } from '../../lib/image';
import { Field, FileDrop, Modal, btnGhost, btnPrimary, inputCls } from './ui';
import { PROJECT_TYPES } from './ProjectSettingsPanel';

/**
 * Add New Project wizard
 *   Step 1 Project Information (name, code, type, developer, location, address, description)
 *   Step 2 Logo & status (PNG/JPG/SVG/WebP → thumbnail สร้างอัตโนมัติ)
 *   Step 3 Buildings (ตั้งต้นจำนวนตึก/ชั้น/ห้องต่อชั้น — สร้างชั้นให้ทันที)
 *   Step 4 Review & create
 */
const suggestCode = (name: string) => {
  const words = name.toUpperCase().replace(/[^A-Z0-9\s]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const joined = words.join('-');
  return joined.length <= 20 ? joined : words.map((w) => w.slice(0, 3)).join('').slice(0, 20);
};

export const ProjectWizard: React.FC<{ onClose: () => void; onCreated: (p: ProjectSummary) => void; onError: (e: unknown) => void }> = ({ onClose, onCreated, onError }) => {
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState({ name: '', code: '', type: 'Condo', developer: '', location: '', address: '', description: '' });
  const [codeTouched, setCodeTouched] = useState(false);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [logo, setLogo] = useState<{ full: string; thumb: string; name: string } | null>(null);
  const [buildings, setBuildings] = useState<{ name: string; code: string; floorsCount: number; unitsPerFloor: number }[]>([{ name: 'Building A', code: 'A', floorsCount: 8, unitsPerFloor: 12 }]);
  const [busy, setBusy] = useState(false);
  const steps = ['Project Information', 'Logo & Status', 'Buildings', 'Review'];
  const valid = [info.name.trim().length > 0 && /^[A-Za-z0-9_-]+$/.test(info.code.trim()), true, buildings.every((b) => b.name.trim()), true];

  const onLogo = async (file: File) => {
    if (!LOGO_MIMES.includes(file.type)) return onError(new Error('Logo must be PNG, JPG, SVG or WebP'));
    try {
      const full = await readAsDataUrl(file);
      setLogo({ full: file.type === 'image/svg+xml' ? full : await makeThumbnail(full, 1024), thumb: await makeThumbnail(full, 256), name: file.name });
    } catch (e) { onError(e); }
  };
  const submit = async () => {
    setBusy(true);
    try {
      const p = await createProject({ ...info, status, ...(logo ? { logo: logo.full, logoThumb: logo.thumb } : {}) });
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (!b.name.trim()) continue;
        await createBuilding(p.id, { name: b.name.trim(), code: b.code.trim(), floorsCount: b.floorsCount, unitsPerFloor: b.unitsPerFloor, createFloors: b.floorsCount > 0, sortOrder: i });
      }
      onCreated(p);
    } catch (e) { onError(e); } finally { setBusy(false); }
  };

  return (
    <Modal title="Add New Project" onClose={onClose} width="max-w-3xl" footer={
      <>
        <button onClick={onClose} className={btnGhost}>Cancel</button>
        {step > 0 && <button onClick={() => setStep(step - 1)} className={btnGhost}><ChevronLeft size={14} /> Back</button>}
        {step < steps.length - 1
          ? <button onClick={() => setStep(step + 1)} disabled={!valid[step]} className={btnPrimary}>Next <ChevronRight size={14} /></button>
          : <button onClick={submit} disabled={busy || !valid.every(Boolean)} className={btnPrimary}><Check size={14} /> {busy ? 'Creating…' : 'Create Project'}</button>}
      </>
    }>
      <ol className="flex items-center gap-2 mb-5 text-[11px] font-black uppercase tracking-wide">
        {steps.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-2', i < steps.length - 1 && 'flex-1')}>
            <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[10px]', i === step ? 'bg-[#c9a84c] text-black' : i < step ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-500')}>{i < step ? <Check size={12} /> : i + 1}</span>
            <span className={cn('hidden sm:inline', i === step ? 'text-slate-900' : 'text-slate-400')}>{s}</span>
            {i < steps.length - 1 && <span className="flex-1 h-px bg-slate-200" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Project Name" required><input className={inputCls} autoFocus value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value, code: codeTouched ? info.code : suggestCode(e.target.value) })} placeholder="MARINA CONDOMINIUM" /></Field>
          <Field label="Project Code" required hint="Short unique code, e.g. MARINA"><input className={inputCls} value={info.code} onChange={(e) => { setCodeTouched(true); setInfo({ ...info, code: e.target.value.toUpperCase() }); }} placeholder="MARINA" /></Field>
          <Field label="Project Type"><select className={inputCls} value={info.type} onChange={(e) => setInfo({ ...info, type: e.target.value })}>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Developer"><input className={inputCls} value={info.developer} onChange={(e) => setInfo({ ...info, developer: e.target.value })} /></Field>
          <Field label="Location"><input className={inputCls} value={info.location} onChange={(e) => setInfo({ ...info, location: e.target.value })} placeholder="Na Jomtien, Pattaya" /></Field>
          <Field label="Address"><input className={inputCls} value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} /></Field>
          <Field label="Description" className="sm:col-span-2"><textarea className={cn(inputCls, 'h-20')} value={info.description} onChange={(e) => setInfo({ ...info, description: e.target.value })} /></Field>
        </div>
      )}
      {step === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Project Logo" hint="PNG · JPG · SVG · WebP. The system generates a 256px thumbnail automatically.">
            <FileDrop accept={LOGO_MIMES.join(',')} label="Upload Project Logo" preview={logo?.thumb} hint={logo?.name} onFile={onLogo} onClear={() => setLogo(null)} previewClass="object-contain" />
          </Field>
          <Field label="Project Status">
            <div className="space-y-2 pt-1">
              {(['active', 'inactive'] as const).map((s) => (
                <label key={s} className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold cursor-pointer', status === s ? 'border-[#c9a84c] bg-amber-50' : 'border-slate-200')}><input type="radio" checked={status === s} onChange={() => setStatus(s)} /> {s === 'active' ? 'Active — visible to sales' : 'Inactive — hidden from sales'}</label>
              ))}
            </div>
          </Field>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">Add the buildings now (floors are created automatically) or skip and add them later under Manage → Buildings.</p>
          {buildings.map((b, i) => (
            <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end rounded-xl border border-slate-200 p-2">
              <Field label="Building name"><input className={inputCls} value={b.name} onChange={(e) => setBuildings(buildings.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></Field>
              <Field label="Code"><input className={inputCls} value={b.code} onChange={(e) => setBuildings(buildings.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} /></Field>
              <Field label="Floors"><input type="number" min={0} max={300} className={inputCls} value={b.floorsCount} onChange={(e) => setBuildings(buildings.map((x, j) => j === i ? { ...x, floorsCount: Number(e.target.value) } : x))} /></Field>
              <Field label="Units / floor"><input type="number" min={0} max={500} className={inputCls} value={b.unitsPerFloor} onChange={(e) => setBuildings(buildings.map((x, j) => j === i ? { ...x, unitsPerFloor: Number(e.target.value) } : x))} /></Field>
              <button onClick={() => setBuildings(buildings.filter((_, j) => j !== i))} className={cn(btnGhost, 'text-rose-600 border-rose-200 justify-center')}>Remove</button>
            </div>
          ))}
          <button onClick={() => { const n = buildings.length; setBuildings([...buildings, { name: `Building ${String.fromCharCode(65 + n)}`, code: String.fromCharCode(65 + n), floorsCount: 8, unitsPerFloor: 12 }]); }} className={btnGhost}>+ Add Building</button>
        </div>
      )}
      {step === 3 && (
        <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4">
          <div className="w-28 h-28 rounded-2xl border bg-slate-50 flex items-center justify-center overflow-hidden">{logo ? <img src={logo.thumb} alt="" className="max-w-full max-h-full object-contain" /> : <span className="text-[10px] font-black text-slate-400">NO LOGO</span>}</div>
          <dl className="text-sm grid grid-cols-[130px_1fr] gap-y-1">
            <dt className="text-slate-500">Name</dt><dd className="font-black">{info.name}</dd>
            <dt className="text-slate-500">Code</dt><dd className="font-bold">{info.code}</dd>
            <dt className="text-slate-500">Type</dt><dd>{info.type}</dd>
            <dt className="text-slate-500">Status</dt><dd className="capitalize">{status}</dd>
            {info.developer && <><dt className="text-slate-500">Developer</dt><dd>{info.developer}</dd></>}
            {info.location && <><dt className="text-slate-500">Location</dt><dd>{info.location}</dd></>}
            <dt className="text-slate-500">Buildings</dt><dd>{buildings.length ? buildings.map((b) => `${b.name} (${b.floorsCount} floors × ${b.unitsPerFloor})`).join(', ') : 'none yet'}</dd>
            <dt className="text-slate-500">Units</dt><dd className="text-slate-500">Generated per floor after creation (Manage → Buildings → Units) or imported from Excel.</dd>
          </dl>
        </div>
      )}
    </Modal>
  );
};
