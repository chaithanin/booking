import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Building2, Layers } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Room } from '../../types';
import { fetchPublicFloorPlans, STATUS_COLORS, unifiedStatusOf, type PlanShape, type PublicFloorPlans } from '../../services/projects';
import { ClickableFloorPlan, UnitPopover } from './ClickableFloorPlan';
import { errorMessage } from './ui';

/**
 * หน้าขาย: Site Plan → Building → Floor → Unit (คลิกได้ทุกชั้น)
 *   สีห้องบนแปลนมาจากสถานะห้องปัจจุบัน (rooms จาก App → อัปเดตตามการ sync)
 */
export const ProjectPlanView: React.FC<{
  projectName: string;
  rooms: Room[];
  isLoggedIn: boolean;
  onBack: () => void;
  onRoomDetail: (room: Room) => void;
  onBook?: (room: Room) => void;
  selectedRooms?: Room[];
}> = ({ projectName, rooms, isLoggedIn, onBack, onRoomDetail, onBook, selectedRooms = [] }) => {
  const [data, setData] = useState<PublicFloorPlans | null>(null);
  const [error, setError] = useState('');
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [floorId, setFloorId] = useState<string | null>(null);
  const [popover, setPopover] = useState<{ room: Room | null; shape: PlanShape } | null>(null);

  useEffect(() => {
    setData(null); setError('');
    fetchPublicFloorPlans(projectName).then((d) => {
      setData(d);
      const withPlans = d.buildings.filter((b) => d.plans.some((p) => p.buildingId === b.id));
      const first = withPlans[0] ?? d.buildings[0];
      if (!d.project?.sitePlanUrl && first) { setBuildingId(first.id); }
    }).catch((e) => setError(errorMessage(e)));
  }, [projectName]);

  const projectRooms = useMemo(() => rooms.filter((r) => String(r.Project || '').trim().toLowerCase() === projectName.trim().toLowerCase()), [rooms, projectName]);
  const building = data?.buildings.find((b) => b.id === buildingId) ?? null;
  const floorsWithPlan = useMemo(() => (building ? building.floors.filter((f) => data?.plans.some((p) => p.floorId === f.id)) : []), [building, data]);
  useEffect(() => { if (building && !floorId) setFloorId(floorsWithPlan[0]?.id ?? building.floors[0]?.id ?? null); }, [building, floorId, floorsWithPlan]);
  const floor = building?.floors.find((f) => f.id === floorId) ?? null;
  const plan = data?.plans.find((p) => p.floorId === floorId) ?? null;
  const floorRooms = useMemo(() => projectRooms.filter((r) => (!building || building.name === 'MAIN' || String(r.Building || '').trim().toLowerCase() === building.name.trim().toLowerCase()) && (!floor || String(r.Floor || '').trim() === floor.label)), [projectRooms, building, floor]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const r of floorRooms) { const k = unifiedStatusOf(r); c[k] = (c[k] ?? 0) + 1; } return c; }, [floorRooms]);

  const siteShapes: PlanShape[] = (data?.project?.sitePlanShapes ?? []).map((s) => ({ id: s.id, room: s.label || data?.buildings.find((b) => b.id === s.buildingId)?.name || '', type: s.type, points: s.points }));

  return (
    <div className="h-full flex flex-col bg-slate-50 overflow-hidden">
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-black text-slate-600 hover:text-slate-900"><ChevronLeft size={16} /> Back</button>
        {data?.project?.logoThumbUrl && <img src={data.project.logoThumbUrl} alt="" className="w-9 h-9 rounded-lg object-contain border" />}
        <div>
          <h2 className="font-display font-black text-slate-900 leading-tight">{projectName}</h2>
          <div className="text-[11px] text-slate-500">{building ? <>{building.name === 'MAIN' ? 'Floor plans' : building.name}{floor ? ` · Floor ${floor.label}` : ''}</> : 'Site plan — choose a building'}</div>
        </div>
        {data && data.buildings.length > 1 && (
          <select className="ml-auto border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold bg-white" value={buildingId ?? ''} onChange={(e) => { setBuildingId(e.target.value || null); setFloorId(null); setPopover(null); }}>
            <option value="">Site plan</option>
            {data.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>
      {error && <div className="p-4 text-sm text-rose-600">{error}</div>}
      {!data && !error && <div className="p-6 text-sm text-slate-500">Loading plans…</div>}
      {data && !data.project && <div className="p-6 text-sm text-slate-500">This project has no floor plans yet. Upload them in Project Management → Buildings &amp; Floors.</div>}
      {data?.project && !building && (
        <div className="flex-1 overflow-auto p-4">
          {data.project.sitePlanUrl ? (
            <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-slate-200 p-3 relative">
              <ClickableFloorPlan imageUrl={data.project.sitePlanUrl} shapes={siteShapes} rooms={[]} onRoomClick={(_r, s) => { const b = data.project!.sitePlanShapes.find((x) => x.id === s.id); if (b?.buildingId) { setBuildingId(b.buildingId); setFloorId(null); } }} />
              <p className="text-[11px] text-slate-500 text-center mt-2">Click a building to open its floor plans.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-w-4xl mx-auto">
              {data.buildings.map((b) => (
                <button key={b.id} onClick={() => { setBuildingId(b.id); setFloorId(null); }} className="rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-[#c9a84c]">
                  {b.imageUrl ? <img src={b.imageUrl} alt="" className="w-full h-24 object-cover rounded-xl mb-2" /> : <div className="w-full h-24 rounded-xl bg-slate-100 flex items-center justify-center text-slate-300 mb-2"><Building2 size={28} /></div>}
                  <div className="font-display font-black text-slate-900">{b.name}</div>
                  <div className="text-[11px] text-slate-500">{b.floors.length} floors · {data.plans.filter((p) => p.buildingId === b.id).length} plans</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {data?.project && building && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <aside className="lg:w-40 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-2 overflow-auto shrink-0">
            <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-2 py-1 flex items-center gap-1"><Layers size={10} /> Floors</div>
            <div className="flex lg:flex-col gap-1">
              {[...building.floors].sort((a, b) => b.number - a.number).map((f) => {
                const has = data.plans.some((p) => p.floorId === f.id);
                return <button key={f.id} onClick={() => { setFloorId(f.id); setPopover(null); }} className={cn('px-3 py-1.5 rounded-lg text-xs font-black text-left whitespace-nowrap', floorId === f.id ? 'bg-slate-900 text-white' : has ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300')} title={has ? `Floor ${f.label}` : 'No plan uploaded'}>FL {f.label.padStart(2, '0')}</button>;
              })}
            </div>
          </aside>
          <div className="flex-1 min-w-0 overflow-auto p-4" onClick={() => setPopover(null)}>
            {plan ? (
              <div className="max-w-6xl mx-auto">
                <div className="flex flex-wrap gap-2 mb-2 text-[10px] font-bold">
                  {Object.entries(STATUS_COLORS).filter(([k]) => counts[k]).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200"><span className="w-2 h-2 rounded-full" style={{ background: v.fill }} />{v.label} {counts[k]}</span>)}
                  <span className="ml-auto text-slate-400">{plan.shapes.length} units mapped · plan v{plan.version}</span>
                </div>
                <div className="relative bg-white rounded-2xl border border-slate-200 p-3">
                  <ClickableFloorPlan imageUrl={plan.fileUrl} shapes={plan.shapes} rooms={floorRooms} selectedRooms={selectedRooms.map((r) => r.Room)} aspect={plan.width && plan.height ? plan.height / plan.width : undefined} onRoomClick={(room, shape) => setPopover({ room, shape })} />
                  {popover && <UnitPopover room={popover.room} shape={popover.shape} onClose={() => setPopover(null)} onDetail={(r) => { setPopover(null); onRoomDetail(r); }} onBook={(r) => { setPopover(null); onBook?.(r); }} canBook={isLoggedIn && !!onBook} />}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">No floor plan for {floor ? `floor ${floor.label}` : 'this floor'} yet.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
