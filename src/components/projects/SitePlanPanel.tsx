import React, { useEffect, useRef, useState } from 'react';
import { Save, Trash2, Undo2, Square, Pentagon, MousePointer2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { updateProject, type PlanShape, type ProjectDetail, type SitePlanShape } from '../../services/projects';
import { preparePlanFile } from '../../lib/image';
import { ClickableFloorPlan } from './ClickableFloorPlan';
import { FileDrop, btnGhost, btnPrimary, inputCls, useToast, Toast } from './ui';

/**
 * Site Plan — แปลนภาพรวมโครงการ: อัปโหลดรูป แล้ววาดพื้นที่ของแต่ละตึก → หน้าขายคลิกตึกเพื่อเข้าแปลนชั้น
 * ใช้ตัววาดเดียวกับแปลนชั้น (พื้นที่ = ตึก แทนห้อง)
 */
export const SitePlanPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onChanged: () => void }> = ({ project, canManage, onChanged }) => {
  const { toast, ok, err } = useToast();
  const [shapes, setShapes] = useState<SitePlanShape[]>(Array.isArray(project.sitePlanShapes) ? project.sitePlanShapes : []);
  const [history, setHistory] = useState<SitePlanShape[][]>([]);
  const [tool, setTool] = useState<'select' | 'rect' | 'polygon'>('rect');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const drag = useRef<{ id: string; last: { x: number; y: number } } | null>(null);
  useEffect(() => { setShapes(Array.isArray(project.sitePlanShapes) ? project.sitePlanShapes : []); setDirty(false); }, [project.sitePlanShapes]);

  const commit = (next: SitePlanShape[]) => { setHistory((h) => [...h.slice(-30), shapes]); setShapes(next); setDirty(true); };
  const asPlan: PlanShape[] = shapes.map((s) => ({ id: s.id, room: s.label || project.buildings.find((b) => b.id === s.buildingId)?.name || '', type: s.type, points: s.points }));
  const unassigned = project.buildings.filter((b) => !shapes.some((s) => s.buildingId === b.id));
  const newShape = (type: 'rect' | 'polygon', points: { x: number; y: number }[]): SitePlanShape => {
    const b = unassigned[0];
    return { id: `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, buildingId: b?.id ?? '', label: b?.name ?? '', type, points };
  };
  const editor = {
    tool, activeId, draft,
    onPointerDown: (p: { x: number; y: number }, id: string | null) => {
      if (tool === 'select') { setActiveId(id); if (id) drag.current = { id, last: p }; }
      else if (tool === 'rect') setDraft([p, p]);
      else { if (draft.length >= 3 && Math.hypot(draft[0].x - p.x, draft[0].y - p.y) < 1.5) { const s = newShape('polygon', draft); commit([...shapes, s]); setActiveId(s.id); setDraft([]); return; } setDraft((d) => [...d, p]); }
    },
    onPointerMove: (p: { x: number; y: number }) => {
      if (tool === 'rect' && draft.length === 2) setDraft([draft[0], p]);
      if (tool === 'select' && drag.current) { const { id, last } = drag.current; const dx = p.x - last.x; const dy = p.y - last.y; drag.current = { id, last: p }; setShapes((prev) => prev.map((s) => s.id === id ? { ...s, points: s.points.map((q) => ({ x: q.x + dx, y: q.y + dy })) } : s)); setDirty(true); }
    },
    onPointerUp: (p: { x: number; y: number }) => {
      if (tool === 'rect' && draft.length === 2) { const a = draft[0]; if (Math.abs(a.x - p.x) > 0.6 && Math.abs(a.y - p.y) > 0.6) { const s = newShape('rect', [{ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y) }, { x: Math.max(a.x, p.x), y: Math.max(a.y, p.y) }]); commit([...shapes, s]); setActiveId(s.id); } setDraft([]); }
      if (drag.current) drag.current = null;
    },
    onDoubleClick: () => { if (tool === 'polygon' && draft.length >= 3) { const s = newShape('polygon', draft); commit([...shapes, s]); setActiveId(s.id); setDraft([]); } },
  };
  const upload = async (file: File) => {
    setBusy(true);
    try { const p = await preparePlanFile(file); await updateProject(project.id, { sitePlan: p.file }); ok('Site plan uploaded'); onChanged(); } catch (e) { err(e); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try { await updateProject(project.id, { sitePlanShapes: shapes }); ok(`Saved ${shapes.length} building areas`); setDirty(false); onChanged(); } catch (e) { err(e); } finally { setBusy(false); }
  };
  const active = shapes.find((s) => s.id === activeId);
  if (!project.sitePlanUrl) {
    return (
      <div className="space-y-3">
        <Toast toast={toast} />
        <p className="text-xs text-slate-500">Upload the project site plan (master plan), then draw an area for each building so buyers can click a building → floor → unit.</p>
        {canManage ? <FileDrop accept="image/png,image/jpeg,image/svg+xml,image/webp,application/pdf" label={busy ? 'Uploading…' : 'Upload site plan'} hint="PNG · JPG · SVG · WebP · PDF (first page)" onFile={upload} busy={busy} /> : <p className="text-sm text-slate-400">No site plan uploaded.</p>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Toast toast={toast} />
      <div className="flex flex-wrap items-center gap-2">
        {canManage && (
          <>
            {([['select', <MousePointer2 size={13} key="s" />, 'Select'], ['rect', <Square size={13} key="r" />, 'Rectangle'], ['polygon', <Pentagon size={13} key="p" />, 'Polygon']] as const).map(([id, icon, label]) => (
              <button key={id} onClick={() => { setTool(id); setDraft([]); }} className={cn(btnGhost, tool === id && 'bg-slate-900 text-white border-slate-900')}>{icon} {label}</button>
            ))}
            <button onClick={() => setHistory((h) => { if (!h.length) return h; setShapes(h[h.length - 1]); setDirty(true); return h.slice(0, -1); })} disabled={!history.length} className={btnGhost}><Undo2 size={13} /></button>
            <label className={cn(btnGhost, 'cursor-pointer')}>Replace image<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} /></label>
            <button onClick={save} disabled={busy || !dirty} className={cn(btnPrimary, 'ml-auto')}><Save size={13} /> {busy ? 'Saving…' : 'Save areas'}</button>
          </>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <ClickableFloorPlan imageUrl={project.sitePlanUrl} shapes={asPlan} rooms={[]} editor={canManage ? editor : undefined} />
          <p className="text-[11px] text-slate-500 mt-2 text-center">{tool === 'rect' ? 'Drag to draw a building area' : tool === 'polygon' ? 'Click corners, double-click to close' : 'Click to select, drag to move'}</p>
        </div>
        <aside className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Selected area</div>
          {active ? (
            <>
              <select className={inputCls} value={active.buildingId} onChange={(e) => { const b = project.buildings.find((x) => x.id === e.target.value); commit(shapes.map((s) => s.id === active.id ? { ...s, buildingId: e.target.value, label: b?.name ?? s.label } : s)); }}>
                <option value="">— choose building —</option>
                {project.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <input className={inputCls} value={active.label} placeholder="Label" onChange={(e) => setShapes((prev) => prev.map((s) => s.id === active.id ? { ...s, label: e.target.value } : s))} onBlur={() => setDirty(true)} />
              <button onClick={() => { commit(shapes.filter((s) => s.id !== active.id)); setActiveId(null); }} className={cn(btnGhost, 'text-rose-600 border-rose-200')}><Trash2 size={13} /> Delete area</button>
            </>
          ) : <p className="text-xs text-slate-500">Draw or click an area.</p>}
          <div className="border-t border-slate-100 pt-2 text-xs space-y-1">
            {shapes.map((s) => <button key={s.id} onClick={() => { setActiveId(s.id); setTool('select'); }} className={cn('w-full text-left px-2 py-1 rounded-lg', activeId === s.id ? 'bg-amber-50' : 'hover:bg-slate-50')}><b>{s.label || 'unnamed'}</b> <span className="text-slate-400">· {s.type}</span></button>)}
            {unassigned.length > 0 && <p className="text-[11px] text-amber-700">Not on plan: {unassigned.map((b) => b.name).join(', ')}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
};
