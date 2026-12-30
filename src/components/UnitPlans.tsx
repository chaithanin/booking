import React from 'react';
import { Layers, Map as MapIcon, ZoomIn } from 'lucide-react';
import type { Room } from '../types';
import { fetchPublicFloorPlans, type PublicFloorPlans } from '../services/projects';
import { resolveUnitPlans } from '../lib/unitPlans';
import { unitPlanHotspots, type PlanHotspot } from '../lib/planHotspots';
import { ImageLightbox } from './ImageLightbox';
import { useT } from '../i18n';

/** แปลนของโครงการโหลดครั้งเดียวต่อโครงการ — เปิดห้องอื่นในโครงการเดิมไม่ต้องยิงซ้ำ (โหลดไม่ได้ก็ไม่จำ ลองใหม่รอบหน้า) */
const planCache = new Map<string, Promise<PublicFloorPlans | null>>();
const loadPlans = (project: string): Promise<PublicFloorPlans | null> => {
  const key = project.trim().toLowerCase();
  let p = planCache.get(key);
  if (!p) {
    p = fetchPublicFloorPlans(project).catch(() => { planCache.delete(key); return null; });
    planCache.set(key, p);
  }
  return p;
};

const STATUS_RING: Record<string, string> = {
  Available: 'border-emerald-500 bg-emerald-400/25',
  Pending: 'border-amber-500 bg-amber-400/25',
  'Waiting Payment': 'border-amber-500 bg-amber-400/25',
  Booked: 'border-rose-500 bg-rose-400/25',
};

/**
 * จุดกดห้องบนแปลน: วงโปร่งใสสีตามสถานะ — กดแล้วเปิดห้องนั้น
 * ห้องที่เปิดอยู่ = หมุด "คุณอยู่ที่นี่" (จุดทองขอบขาว + วงกระพริบ + ป้ายเลขห้อง) วาดทับบนสุดเพื่อให้เห็นตำแหน่งของเราบนแปลนทันที
 */
export const PlanHotspots: React.FC<{ spots: PlanHotspot[]; currentRoom: string; /** px บนการ์ด หรือ 'rel' = สัดส่วนของความกว้างรูป (ในหน้าซูม รูปถูกย่อ/ขยาย) */ size: number | 'rel'; onPick: (room: Room) => void }> = ({ spots, currentRoom, size, onPick }) => {
  const { bi } = useT();
  const others = spots.filter((sp) => String(sp.room.Room) !== currentRoom);
  const here = spots.find((sp) => String(sp.room.Room) === currentRoom);
  const rel = size === 'rel';
  return (
    // กล่อง container: ในหน้าซูมตัวอักษรของป้ายใช้หน่วย cqw (สัดส่วนความกว้างรูป) จึงย่อ/ขยายพร้อมรูป
    <div className="pointer-events-none absolute inset-0" style={{ containerType: 'inline-size' }}>
      {others.map(({ room, x, y }) => (
        <button
          key={`${room.Room}`}
          type="button"
          data-testid={`plan-unit-${room.Room}`}
          aria-label={`${bi('ห้อง', 'Unit')} ${room.Room} · ${room.Status}`}
          title={`${room.Room} · ${room.Status}`}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onPick(room); }}
          style={rel ? { left: `${x}%`, top: `${y}%`, width: '2.6%', aspectRatio: '1 / 1' } : { left: `${x}%`, top: `${y}%`, width: size as number, height: size as number }}
          className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border-2 transition-transform hover:scale-125 focus-visible:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${STATUS_RING[String(room.Status)] ?? 'border-slate-400 bg-slate-300/25'}`}
        />
      ))}
      {here && (() => {
        const { room, x, y } = here;
        // ป้ายอยู่เหนือหมุด; ใกล้ขอบบนให้ย้ายลงล่าง ใกล้ขอบซ้าย/ขวาให้ชิดเข้าด้านใน เพื่อไม่ให้ป้ายถูกตัด
        const below = y < 16;
        const align = x < 22 ? 'left-0' : x > 78 ? 'right-0' : 'left-1/2 -translate-x-1/2';
        const dot = rel ? { width: '3.8cqw', height: '3.8cqw' } : { width: (size as number) + 6, height: (size as number) + 6 };
        return (
          <div
            data-testid="plan-current-unit"
            role="img"
            aria-label={`${bi('คุณอยู่ที่นี่', 'You are here')}: ${bi('ห้อง', 'Unit')} ${room.Room}`}
            style={{ left: `${x}%`, top: `${y}%` }}
            className="pointer-events-none absolute z-10 h-0 w-0"
          >
            <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#c9a84c]/60 animate-ping motion-reduce:animate-none" style={dot} />
            <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#c9a84c] shadow-[0_0_0_2px_#0f172a,0_2px_6px_rgba(0,0,0,0.5)]" style={dot} />
            <span
              className={`absolute ${align} ${below ? 'top-full mt-[1.2em]' : 'bottom-full mb-[1.2em]'} flex flex-col items-center whitespace-nowrap rounded-md bg-slate-900 px-[0.6em] py-[0.25em] font-black leading-tight text-[#c9a84c] shadow-lg ring-1 ring-[#c9a84c]`}
              style={{ fontSize: rel ? '2.3cqw' : 9 }}
            >
              <span>{room.Room}</span>
              <span className="text-[0.82em] font-bold text-white">{bi('คุณอยู่ที่นี่', 'You are here')}</span>
            </span>
          </div>
        );
      })()}
    </div>
  );
};

const PlanCard: React.FC<{ testId: string; icon: React.ReactNode; label: string; caption: string; src: string; alt: string; onOpen: () => void; onBroken: () => void; spots?: PlanHotspot[]; currentRoom?: string; onPick?: (room: Room) => void }> = ({ testId, icon, label, caption, src, alt, onOpen, onBroken, spots = [], currentRoom = '', onPick }) => {
  const { bi } = useT();
  const interactive = spots.length > 0 && !!onPick;
  // แปลนแบบแถบยาว (เช่น Marina) ห้องเรียงชิดกัน วงเล็กลงเพื่อไม่ทับกัน — ขยายดูแล้วกดได้ชัดในหน้าซูม
  const [wide, setWide] = React.useState(false);
  return (
    <figure data-testid={testId} className="m-0 flex flex-col rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
      <figcaption className="flex flex-col gap-0.5 px-3 py-2 bg-slate-900">
        <span className="flex items-center gap-1.5 whitespace-nowrap text-[10px] font-black uppercase tracking-[0.18em] text-[#c9a84c]">{icon}{label}</span>
        <span className="text-[11px] font-bold text-slate-200">{caption}</span>
      </figcaption>
      <div className="relative bg-white p-2 border-t border-[#c9a84c]/40">
        {interactive ? (
          // กล่องหดเท่าภาพที่แสดงจริง จุดกดที่เป็น % จึงตรงกับตำแหน่งห้องบนภาพ
          <div className="relative mx-auto w-fit max-w-full" data-testid={`${testId}-interactive`}>
            <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="block h-auto w-auto max-w-full max-h-52 sm:max-h-60" onError={onBroken}
              onLoad={(e) => { const i = e.currentTarget; setWide(i.naturalHeight > 0 && i.naturalWidth / i.naturalHeight > 2.5); }} />
            <PlanHotspots spots={spots} currentRoom={currentRoom} size={wide ? 10 : 14} onPick={onPick!} />
          </div>
        ) : (
          <button type="button" onClick={onOpen} title={bi('แตะเพื่อขยาย', 'Tap to enlarge')} className="group block w-full cursor-zoom-in hover:bg-[#c9a84c]/5 transition-colors">
            <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="w-full h-44 sm:h-52 object-contain" onError={onBroken} />
          </button>
        )}
        <button
          type="button"
          onClick={onOpen}
          className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-slate-900/85 text-[#c9a84c] px-2 py-1 text-[9px] font-black uppercase tracking-widest opacity-90 hover:opacity-100 transition-opacity"
        >
          <ZoomIn size={10} /> {interactive ? bi('ขยาย / เลือกห้อง', 'Zoom / pick unit') : bi('ขยาย', 'Zoom')}
        </button>
      </div>
      {interactive && (
        <p className="px-3 pb-2 pt-0 bg-white text-[10px] font-semibold text-slate-500" data-testid={`${testId}-hint`}>
          {bi('แตะวงกลมเพื่อเปิดห้องนั้น · หมุดทอง = ตำแหน่งของคุณ', 'Tap a circle to open that unit · gold pin = you are here')}
        </p>
      )}
    </figure>
  );
};

/**
 * หน้ารายละเอียดห้อง: แปลนชั้นของห้องนี้ + Master Plan ของโครงการ (แตะเพื่อขยาย/ซูม)
 * ไม่มีแปลนชนิดไหนก็ไม่แสดงกล่องนั้น — ไม่มีทั้งสองก็ไม่แสดงส่วนนี้เลย
 */
export const UnitPlans: React.FC<{ room: Room; /** ห้องทั้งหมดของโครงการ ใช้หาห้องที่กดได้บนแปลน */ rooms?: Room[]; /** กดห้องบนแปลน → เปิดห้องนั้น */ onOpenRoom?: (room: Room) => void }> = ({ room, rooms, onOpenRoom }) => {
  const { bi } = useT();
  const [data, setData] = React.useState<PublicFloorPlans | null>(null);
  const [broken, setBroken] = React.useState<string[]>([]);
  const [zoom, setZoom] = React.useState<{ src: string; title: string; kind: 'floor' | 'master' } | null>(null);
  const project = String(room.Project ?? '');

  React.useEffect(() => {
    let alive = true;
    setData(null);
    setBroken([]);
    setZoom(null);
    if (project) loadPlans(project).then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, [project]);

  const plans = resolveUnitPlans(room, data);
  const floorPlan = plans.floorPlanUrl && !broken.includes(plans.floorPlanUrl) ? plans.floorPlanUrl : undefined;
  const masterPlan = plans.masterPlanUrl && !broken.includes(plans.masterPlanUrl) ? plans.masterPlanUrl : undefined;
  if (!floorPlan && !masterPlan) return null;

  const projectName = project.replace(/^Project\s+/i, '');
  const floorCaption = `${bi('ตึก', 'Building')} ${room.Building || '-'} · ${bi('ชั้น', 'Floor')} ${room.Floor || '-'}`;
  const floorSpots = React.useMemo(() => (onOpenRoom ? unitPlanHotspots(room, rooms, 'floor') : []), [room, rooms, onOpenRoom]);
  const masterSpots = React.useMemo(() => (onOpenRoom ? unitPlanHotspots(room, rooms, 'master') : []), [room, rooms, onOpenRoom]);
  const pick = (r: Room) => { setZoom(null); onOpenRoom?.(r); };
  const zoomSpots = zoom?.kind === 'floor' ? floorSpots : zoom?.kind === 'master' ? masterSpots : [];
  const markBroken = (src: string) => setBroken((b) => (b.includes(src) ? b : [...b, src]));

  return (
    <section data-testid="unit-plans" className="mb-4">
      <span className="block text-[10px] text-slate-400 font-black uppercase tracking-widest mb-2">{bi('แปลนห้อง และผังโครงการ', 'Floor plan & master plan')}</span>
      <div className={floorPlan && masterPlan ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
        {floorPlan && (
          <PlanCard testId="unit-floor-plan" icon={<Layers size={11} />} label={bi('แปลนชั้น', 'Floor plan')} caption={floorCaption}
            src={floorPlan} alt={`${bi('แปลนชั้น', 'Floor plan')} ${floorCaption}`}
            onOpen={() => setZoom({ src: floorPlan, title: `${projectName} · ${floorCaption}`, kind: 'floor' })} onBroken={() => markBroken(floorPlan)}
            spots={floorSpots} currentRoom={String(room.Room)} onPick={pick} />
        )}
        {masterPlan && (
          <PlanCard testId="unit-master-plan" icon={<MapIcon size={11} />} label={bi('ผังโครงการ', 'Master plan')} caption={projectName}
            src={masterPlan} alt={`${bi('ผังโครงการ', 'Master plan')} ${projectName}`}
            onOpen={() => setZoom({ src: masterPlan, title: `${projectName} · ${bi('ผังโครงการ', 'Master plan')}`, kind: 'master' })} onBroken={() => markBroken(masterPlan)}
            spots={masterSpots} currentRoom={String(room.Room)} onPick={pick} />
        )}
      </div>
      <ImageLightbox open={!!zoom} onClose={() => setZoom(null)} src={zoom?.src} title={zoom?.title}
        overlay={zoomSpots.length ? <PlanHotspots spots={zoomSpots} currentRoom={String(room.Room)} size="rel" onPick={pick} /> : undefined} />
    </section>
  );
};
