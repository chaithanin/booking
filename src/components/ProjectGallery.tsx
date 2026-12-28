import React from 'react';
import { Images } from 'lucide-react';
import type { Room } from '../types';
import { projectGalleryOf } from '../lib/projectGallery';
import { ImageLightbox } from './ImageLightbox';
import { useT } from '../i18n';

/**
 * รูปโครงการ (สระ คาเฟ่ ฟิตเนส ล็อบบี้ ฯลฯ) ใต้แปลนในหน้ารายละเอียดห้อง — แถบรูปเลื่อนแนวนอน แตะเพื่อดูเต็มจอ เลื่อนรูปถัดไป/ก่อนหน้าได้
 * ไม่มีชุดรูปของโครงการนั้น = ไม่แสดง
 */
export const ProjectGallery: React.FC<{ room: Room }> = ({ room }) => {
  const { bi, lang } = useT();
  const photos = React.useMemo(() => projectGalleryOf(room.Project), [room.Project]);
  const [broken, setBroken] = React.useState<string[]>([]);
  const [index, setIndex] = React.useState<number | null>(null);
  React.useEffect(() => { setIndex(null); }, [room.Project]);

  const shown = photos.filter((p) => !broken.includes(p.src));
  if (!shown.length) return null;
  const projectName = String(room.Project ?? '').replace(/^Project\s+/i, '');
  const label = (i: number) => (lang === 'th' ? shown[i].th : shown[i].en);
  const go = (d: number) => setIndex((i) => (i === null ? i : (i + d + shown.length) % shown.length));

  return (
    <section data-testid="project-gallery" className="mb-4">
      <span className="flex items-center gap-1.5 text-[10px] text-slate-400 font-black uppercase tracking-widest mb-2">
        <Images size={11} /> {bi('รูปโครงการ', 'Project photos')} · {projectName} <span className="tabular-nums text-slate-300">({shown.length})</span>
      </span>
      <div className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory">
        {shown.map((p, i) => (
          <button key={p.src} type="button" onClick={() => setIndex(i)} title={label(i)}
            className="group relative shrink-0 snap-start w-36 sm:w-44 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-left hover:border-[#c9a84c] transition-colors">
            <img src={p.src} alt={label(i)} loading="lazy" decoding="async" className="h-24 sm:h-28 w-full object-cover transition-transform duration-300 group-hover:scale-105"
              onError={() => setBroken((b) => (b.includes(p.src) ? b : [...b, p.src]))} />
            <span className="block truncate bg-slate-900 px-2 py-1 text-[10px] font-bold text-[#c9a84c]">{label(i)}</span>
          </button>
        ))}
      </div>
      <ImageLightbox
        open={index !== null}
        onClose={() => setIndex(null)}
        src={index !== null ? shown[index]?.src : undefined}
        title={index !== null ? `${projectName} · ${label(index)}` : undefined}
        position={index !== null ? `${index + 1} / ${shown.length}` : undefined}
        onPrev={shown.length > 1 ? () => go(-1) : undefined}
        onNext={shown.length > 1 ? () => go(1) : undefined}
      />
    </section>
  );
};
