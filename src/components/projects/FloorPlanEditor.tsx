import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, Square, Pentagon, Trash2, Save, Upload, Wand2, Undo2, ChevronLeft } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Room } from '../../types';
import { ClickableFloorPlan } from './ClickableFloorPlan';
import { deleteFloorPlan, getFloorPlan, saveFloorPlanShapes, uploadFloorPlan, type FloorPlanDetail, type PlanShape, STATUS_COLORS } from '../../services/projects';
import { PLAN_ACCEPT, preparePlanFile } from '../../lib/image';
import { moveShape } from '../../lib/planShapes';
import { btnDanger, btnDark, btnGhost, btnPrimary, inputCls, useToast, Toast, FileDrop } from './ui';

/**
 * Floor Plan Editor — ลาก/วาดพื้นที่ห้องบนแปลนชั้น แล้วผูกกับเลขห้อง
 *   เครื่องมือ: Select (ย้าย/เลือก), Rectangle (ลากเป็นกรอบ), Polygon (คลิกทีละจุด ดับเบิลคลิกปิดรูป)
 *   พิกัดเก็บเป็นเปอร์เซ็นต์ของรูป → ใช้ได้ทุกขนาดจอ; บันทึกลง FloorPlan.shapes
 */
const MIN_SIZE = 0.6; // เปอร์เซ็นต์ — กรอบเล็กกว่านี้ถือว่าคลิกพลาด

const newId = () => `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const FloorPlanEditor: React.FC<{ planId: string; onClose: () => void; onChanged?: () => void }> = ({ planId, onClose, onChanged }) => {
  const [plan, setPlan] = useState<FloorPlanDetail | null>(null);
  const [shapes, setShapes] = useState<PlanShape[]>([]);
  const [history, setHistory] = useState<PlanShape[][]>([]);
  const [tool, setTool] = useState<'select' | 'rect' | 'polygon'>('rect');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number }[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const drag = useRef<{ id: string; last: { x: number; y: number } } | null>(null);
  const { toast, ok, err } = useToast();

  const load = useCallback(async (id: string) => {
    const p = await getFloorPlan(id);
    setPlan(p);
    setShapes(Array.isArray(p.shapes) ? p.shapes : []);
    setHistory([]);
    setDirty(false);
    setActiveId(null);
  }, []);
  useEffect(() => { load(planId).catch(err); }, [planId, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const rooms: Room[] = useMemo(() => (plan?.rooms ?? []).map((r) => ({ Room: r.room, Status: r.status as Room['Status'], Note: r.note, Type: r.type, Size: r.size, Price: r.price, PriceTC: r.priceTC, PriceFQ: r.priceFQ, PriceTQ: r.priceTQ, Quota: r.quota as Room['Quota'], Building: plan?.building?.name || '', Floor: plan?.floor?.label || '', View: '', LastUpdate: '' })), [plan]);
  const assigned = useMemo(() => new Set(shapes.map((s) => s.room.toUpperCase()).filter(Boolean)), [shapes]);
  const unassignedRooms = useMemo(() => rooms.filter((r) => !assigned.has(String(r.Room).toUpperCase())), [rooms, assigned]);
  const active = shapes.find((s) => s.id === activeId) ?? null;

  const commit = (next: PlanShape[]) => { setHistory((h) => [...h.slice(-30), shapes]); setShapes(next); setDirty(true); };
  const undo = () => { setHistory((h) => { if (!h.length) return h; setShapes(h[h.length - 1]); setDirty(true); return h.slice(0, -1); }); };
  const nextRoom = () => unassignedRooms[0]?.Room ?? '';

  const finishRect = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    if (Math.abs(a.x - b.x) < MIN_SIZE || Math.abs(a.y - b.y) < MIN_SIZE) return;
    const s: PlanShape = { id: newId(), room: String(nextRoom()).toUpperCase(), type: 'rect', points: [{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }] };
    commit([...shapes, s]);
    setActiveId(s.id);
  };
  const finishPolygon = (pts: { x: number; y: number }[]) => {
    if (pts.length < 3) return;
    const s: PlanShape = { id: newId(), room: String(nextRoom()).toUpperCase(), type: 'polygon', points: pts };
    commit([...shapes, s]);
    setActiveId(s.id);
  };

  const editor = {
    tool, activeId, draft,
    onPointerDown: (p: { x: number; y: number }, shapeId: string | null) => {
      if (tool === 'select') {
        setActiveId(shapeId);
        // เก็บสถานะ "ก่อนลาก" ไว้ตั้งแต่ตอนกด ไม่ใช่ตอนปล่อย
        // ของเดิมเก็บตอนปล่อยซึ่งเป็นตำแหน่งที่ลากไปแล้ว กด undo จึงไม่มีอะไรเกิดขึ้น
        if (shapeId) { drag.current = { id: shapeId, last: p }; setHistory((h) => [...h.slice(-30), shapes]); }
      } else if (tool === 'rect') {
        setDraft([p, p]);
      } else {
        // polygon: คลิกจุดแรกซ้ำ (ใกล้ ๆ) = ปิดรูป
        if (draft.length >= 3 && Math.hypot(draft[0].x - p.x, draft[0].y - p.y) < 1.5) { finishPolygon(draft); setDraft([]); return; }
        setDraft((d) => [...d, p]);
      }
    },
    onPointerMove: (p: { x: number; y: number }) => {
      if (tool === 'rect' && draft.length === 2) setDraft([draft[0], p]);
      if (tool === 'select' && drag.current) {
        const { id, last } = drag.current;
        const dx = p.x - last.x; const dy = p.y - last.y;
        drag.current = { id, last: p };
        setShapes((prev) => prev.map((s) => (s.id === id ? moveShape(s, dx, dy) : s)));
        setDirty(true);
      }
    },
    onPointerUp: (p: { x: number; y: number }) => {
      if (tool === 'rect' && draft.length === 2) { finishRect(draft[0], p); setDraft([]); }
      if (drag.current) drag.current = null;
    },
    onDoubleClick: (_p: { x: number; y: number }) => { if (tool === 'polygon' && draft.length >= 3) { finishPolygon(draft); setDraft([]); } },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (e.key === 'Escape') { setDraft([]); setActiveId(null); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && activeId) { commit(shapes.filter((s) => s.id !== activeId)); setActiveId(null); }
      if (e.key === 'v') setTool('select'); if (e.key === 'r') setTool('rect'); if (e.key === 'p') setTool('polygon');
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = async () => {
    if (!plan) return;
    setSaving(true);
    try {
      const r = await saveFloorPlanShapes(plan.id, shapes, size ?? undefined);
      setShapes(r.shapes);
      setDirty(false);
      ok(`Saved ${r.shapes.length} unit areas`);
      onChanged?.();
    } catch (e) { err(e); } finally { setSaving(false); }
  };

  const autoAssign = () => {
    // เรียงพื้นที่จากซ้ายบน → ขวาล่าง แล้วใส่เลขห้องที่ยังไม่ได้ผูกตามลำดับ
    const pool = [...unassignedRooms].map((r) => String(r.Room).toUpperCase());
    const order = [...shapes].sort((a, b) => { const ca = center(a); const cb = center(b); return Math.round(ca.y / 8) - Math.round(cb.y / 8) || ca.x - cb.x; });
    const next = shapes.map((s) => ({ ...s }));
    for (const s of order) { if (!s.room && pool.length) { const target = next.find((n) => n.id === s.id)!; target.room = pool.shift()!; } }
    commit(next);
  };

  const uploadVersion = async (file: File) => {
    if (!plan?.floorId) return;
    setUploading(true);
    try {
      const prepared = await preparePlanFile(file);
      const r = await uploadFloorPlan(plan.floorId, { file: prepared.file, source: prepared.source, width: prepared.width, height: prepared.height });
      ok(`Uploaded version ${r.version} (unit areas carried over)${prepared.droppedSource ? ' · PDF ต้นฉบับใหญ่เกินไป เก็บเฉพาะรูปหน้าแรก' : ''}`);
      await load(r.id);
      onChanged?.();
    } catch (e) { err(e); } finally { setUploading(false); }
  };

  const removePlan = async () => {
    if (!plan) return;
    if (!window.confirm(`Delete floor plan version ${plan.version}? Unit areas on this version will be lost.`)) return;
    try { await deleteFloorPlan(plan.id); ok('Floor plan deleted'); onChanged?.(); onClose(); } catch (e) { err(e); }
  };

  if (!plan) return <div className="p-8 text-sm text-slate-500">Loading floor plan…</div>;
  const tools: { id: typeof tool; icon: React.ReactNode; label: string; key: string }[] = [
    { id: 'select', icon: <MousePointer2 size={14} />, label: 'Select / Move', key: 'V' },
    { id: 'rect', icon: <Square size={14} />, label: 'Rectangle', key: 'R' },
    { id: 'polygon', icon: <Pentagon size={14} />, label: 'Polygon', key: 'P' },
  ];
  return (
    <div className="flex flex-col h-full bg-slate-100">
      <Toast toast={toast} />
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
        <button onClick={() => { if (dirty && !window.confirm('Discard unsaved changes?')) return; onClose(); }} className={btnGhost}><ChevronLeft size={14} /> Back</button>
        <div className="font-display font-black text-slate-900">
          {plan.project.name} · {plan.building?.name && plan.building.name !== 'MAIN' ? `${plan.building.name} · ` : ''}Floor {plan.floor?.label ?? '-'}
          <span className="ml-2 text-[10px] font-bold text-slate-400 uppercase">v{plan.version}{dirty ? ' · unsaved' : ''}</span>
        </div>
        <div className="flex items-center gap-1 ml-auto">
          {tools.map((t) => (
            <button key={t.id} onClick={() => { setTool(t.id); setDraft([]); }} title={`${t.label} (${t.key})`} className={cn(btn2, tool === t.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300')}>{t.icon} <span className="hidden sm:inline">{t.label}</span></button>
          ))}
          <button onClick={undo} disabled={!history.length} className={btnGhost} title="Undo (Ctrl+Z)"><Undo2 size={14} /></button>
          <button onClick={autoAssign} disabled={!shapes.some((s) => !s.room) || !unassignedRooms.length} className={btnGhost} title="Assign unit numbers to unnamed areas in reading order"><Wand2 size={14} /> Auto-assign</button>
          <button onClick={save} disabled={saving || !dirty} className={btnPrimary}><Save size={14} /> {saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <div className="flex-1 min-w-0 overflow-auto p-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3 max-w-[1400px] mx-auto">
            <ClickableFloorPlan imageUrl={plan.fileUrl} shapes={shapes} rooms={rooms} editor={editor} onImageLoad={setSize} aspect={plan.width && plan.height ? plan.height / plan.width : undefined} />
          </div>
          <p className="text-[11px] text-slate-500 mt-2 text-center">
            {tool === 'rect' ? 'Drag on the plan to draw a unit area.' : tool === 'polygon' ? 'Click to add corners; double-click or click the first point to close the shape.' : 'Click an area to select it, drag to move. Delete key removes it.'}
          </p>
        </div>
        <aside className="w-full lg:w-80 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[45vh] lg:max-h-none">
          <div className="p-4 border-b border-slate-200">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Selected area</div>
            {active ? (
              <div className="space-y-2">
                <select className={inputCls} value={active.room} onChange={(e) => commit(shapes.map((s) => s.id === active.id ? { ...s, room: e.target.value.toUpperCase() } : s))}>
                  <option value="">— choose unit —</option>
                  {rooms.map((r) => <option key={r.Room} value={String(r.Room).toUpperCase()} disabled={assigned.has(String(r.Room).toUpperCase()) && String(r.Room).toUpperCase() !== active.room}>{r.Room} · {r.Status}{r.Type ? ` · ${r.Type}` : ''}</option>)}
                </select>
                <input className={inputCls} placeholder="or type a unit number" value={active.room} onChange={(e) => setShapes((prev) => prev.map((s) => s.id === active.id ? { ...s, room: e.target.value.toUpperCase() } : s))} onBlur={() => setDirty(true)} />
                <div className="flex gap-2">
                  <button onClick={() => { commit(shapes.filter((s) => s.id !== active.id)); setActiveId(null); }} className={btnDanger}><Trash2 size={13} /> Delete area</button>
                </div>
              </div>
            ) : <p className="text-xs text-slate-500">Draw or click an area on the plan.</p>}
          </div>
          <div className="p-4 border-b border-slate-200 text-xs">
            <div className="flex justify-between font-bold text-slate-700"><span>Areas on plan</span><span>{shapes.length}</span></div>
            <div className="flex justify-between text-slate-500"><span>Units on this floor</span><span>{rooms.length}</span></div>
            <div className="flex justify-between text-slate-500"><span>Units not on plan yet</span><span className={unassignedRooms.length ? 'text-amber-600 font-bold' : ''}>{unassignedRooms.length}</span></div>
            <div className="flex flex-wrap gap-1 mt-2">
              {Object.entries(STATUS_COLORS).slice(0, 5).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1 text-[10px] text-slate-500"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: v.fill }} />{v.label}</span>)}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {shapes.map((s, i) => {
              const r = rooms.find((x) => String(x.Room).toUpperCase() === s.room);
              return (
                <button key={s.id} onClick={() => { setActiveId(s.id); setTool('select'); }} className={cn('w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs', activeId === s.id ? 'bg-amber-50 border border-[#c9a84c]' : 'hover:bg-slate-50 border border-transparent')}>
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: r ? (STATUS_COLORS[statusKey(r)]?.fill ?? '#94a3b8') : '#cbd5e1' }} />
                  <span className="font-black w-16 truncate">{s.room || <span className="text-rose-500">#{i + 1} unset</span>}</span>
                  <span className="text-slate-400 truncate flex-1">{s.type === 'rect' ? 'Rectangle' : `Polygon · ${s.points.length} pts`}{r ? ` · ${r.Status}` : s.room ? ' · not in system' : ''}</span>
                </button>
              );
            })}
            {!shapes.length && <p className="text-xs text-slate-400 p-2">No unit areas yet.</p>}
          </div>
          <div className="p-3 border-t border-slate-200 space-y-2">
            <FileDrop accept={PLAN_ACCEPT} label={uploading ? 'Converting…' : 'Upload new plan version'} hint="PNG · JPG · WebP · PDF (first page)" onFile={uploadVersion} busy={uploading} />
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Versions: {plan.versions.map((v) => `v${v.version}`).join(', ')}</span>
              <button onClick={removePlan} className="text-[11px] font-bold text-rose-600 hover:underline">Delete this version</button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

const btn2 = 'inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-black border transition';
const center = (s: PlanShape) => (s.type === 'rect' ? { x: (s.points[0].x + s.points[1].x) / 2, y: (s.points[0].y + s.points[1].y) / 2 } : { x: s.points.reduce((a, p) => a + p.x, 0) / s.points.length, y: s.points.reduce((a, p) => a + p.y, 0) / s.points.length });
const statusKey = (r: Room) => (r.Status === 'Booked' ? 'SOLD' : r.Status === 'Waiting Payment' ? 'BOOKED' : r.Status === 'Reserved' ? 'RESERVED' : r.Status === 'Pending' ? 'HOLDING' : 'AVAILABLE');
