import React from 'react';
import { Layers, Map as MapIcon, ZoomIn } from 'lucide-react';
import type { Room } from '../types';
import { fetchPublicFloorPlans, type PublicFloorPlans } from '../services/projects';
import { resolveUnitPlans } from '../lib/unitPlans';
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

const PlanCard: React.FC<{ testId: string; icon: React.ReactNode; label: string; caption: string; src: string; alt: string; onOpen: () => void; onBroken: () => void }> = ({ testId, icon, label, caption, src, alt, onOpen, onBroken }) => {
  const { bi } = useT();
  return (
    <figure data-testid={testId} className="m-0 flex flex-col rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
      <figcaption className="flex flex-col gap-0.5 px-3 py-2 bg-slate-900">
        <span className="flex items-center gap-1.5 whitespace-nowrap text-[10px] font-black uppercase tracking-[0.18em] text-[#c9a84c]">{icon}{label}</span>
        <span className="text-[11px] font-bold text-slate-200">{caption}</span>
      </figcaption>
      <button
        type="button"
        onClick={onOpen}
        title={bi('แตะเพื่อขยาย', 'Tap to enlarge')}
        className="group relative block w-full bg-white p-2 cursor-zoom-in border-t border-[#c9a84c]/40 hover:bg-[#c9a84c]/5 transition-colors"
      >
        <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="w-full h-44 sm:h-52 object-contain" onError={onBroken} />
        <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-slate-900/85 text-[#c9a84c] px-2 py-1 text-[9px] font-black uppercase tracking-widest opacity-90 group-hover:opacity-100">
          <ZoomIn size={10} /> {bi('ขยาย', 'Zoom')}
        </span>
      </button>
    </figure>
  );
};

/**
 * หน้ารายละเอียดห้อง: แปลนชั้นของห้องนี้ + Master Plan ของโครงการ (แตะเพื่อขยาย/ซูม)
 * ไม่มีแปลนชนิดไหนก็ไม่แสดงกล่องนั้น — ไม่มีทั้งสองก็ไม่แสดงส่วนนี้เลย
 */
export const UnitPlans: React.FC<{ room: Room }> = ({ room }) => {
  const { bi } = useT();
  const [data, setData] = React.useState<PublicFloorPlans | null>(null);
  const [broken, setBroken] = React.useState<string[]>([]);
  const [zoom, setZoom] = React.useState<{ src: string; title: string } | null>(null);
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
  const markBroken = (src: string) => setBroken((b) => (b.includes(src) ? b : [...b, src]));

  return (
    <section data-testid="unit-plans" className="mb-4">
      <span className="block text-[10px] text-slate-400 font-black uppercase tracking-widest mb-2">{bi('แปลนห้อง และผังโครงการ', 'Floor plan & master plan')}</span>
      <div className={floorPlan && masterPlan ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
        {floorPlan && (
          <PlanCard testId="unit-floor-plan" icon={<Layers size={11} />} label={bi('แปลนชั้น', 'Floor plan')} caption={floorCaption}
            src={floorPlan} alt={`${bi('แปลนชั้น', 'Floor plan')} ${floorCaption}`}
            onOpen={() => setZoom({ src: floorPlan, title: `${projectName} · ${floorCaption}` })} onBroken={() => markBroken(floorPlan)} />
        )}
        {masterPlan && (
          <PlanCard testId="unit-master-plan" icon={<MapIcon size={11} />} label={bi('ผังโครงการ', 'Master plan')} caption={projectName}
            src={masterPlan} alt={`${bi('ผังโครงการ', 'Master plan')} ${projectName}`}
            onOpen={() => setZoom({ src: masterPlan, title: `${projectName} · ${bi('ผังโครงการ', 'Master plan')}` })} onBroken={() => markBroken(masterPlan)} />
        )}
      </div>
      <ImageLightbox open={!!zoom} onClose={() => setZoom(null)} src={zoom?.src} title={zoom?.title} />
    </section>
  );
};
