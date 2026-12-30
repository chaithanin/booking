import React from 'react';
import { APP_CACHE_BUSTER, cn } from '../lib/utils';
import { loveitMatrixPlan } from '../lib/loveitPlans';
import { ImageLightbox } from './ImageLightbox';

/**
 * ผังโครงการ + ผังตึก ที่วางคู่กันใต้ตาราง Matrix
 *
 * ของเดิมเป็น <img className="h-full object-contain"> สองอันเรียงกันในแถว flex
 * ซึ่งกำหนดแต่ความสูง ความกว้างจึงเท่ากับ ความสูง × สัดส่วนภาพ สองรูปรวมกันแล้ว
 * กว้างเกินกรอบ ผังจึงล้นออกนอกกล่องทุกครั้งที่จอไม่กว้างพอ
 *
 * แก้โดยให้แต่ละรูปกินครึ่งแถวเท่าๆ กัน (flex-1 + min-w-0 กัน flex item ไม่ให้ดัน
 * ความกว้างตามเนื้อหา) แล้ว object-contain ย่อให้พอดีช่องของตัวเอง
 *
 * ผังย่อขนาดนี้อ่านเลขห้องไม่ออก จึงกดเปิดดูเต็มจอแล้วซูมได้
 */
export interface LoveitPlanPairProps {
  building: string;
  /** ความสูงของแถว — หน้าเว็บกับหน้าสำหรับพิมพ์ใช้คนละขนาด */
  className?: string;
  /** หน้าสำหรับพิมพ์ไม่ต้องกดได้ เพราะกล่องเต็มจอไม่มีความหมายบนกระดาษ */
  zoomable?: boolean;
}

export const LoveitPlanPair: React.FC<LoveitPlanPairProps> = ({ building, className, zoomable = true }) => {
  const [zoom, setZoom] = React.useState<{ src: string; title: string } | null>(null);
  const b = String(building).trim().toUpperCase();

  const plans = [
    { src: `/LOVEIT/MASTERPLAN.jpg?v=${APP_CACHE_BUSTER}`, title: 'Love It Wongamat · Master Plan' },
    { src: loveitMatrixPlan(b), title: `Love It Wongamat · Building ${b}` },
  ].filter((p): p is { src: string; title: string } => !!p.src);

  return (
    <>
      <div className={cn('flex justify-center items-stretch gap-4 w-full overflow-hidden', className)}>
        {plans.map((p) => (
          <img
            key={p.title}
            src={p.src}
            alt={p.title}
            onClick={zoomable ? () => setZoom(p) : undefined}
            className={cn('flex-1 min-w-0 w-full h-full object-contain', zoomable && 'cursor-zoom-in')}
            referrerPolicy="no-referrer"
          />
        ))}
      </div>
      {zoomable && (
        <ImageLightbox open={!!zoom} onClose={() => setZoom(null)} src={zoom?.src} title={zoom?.title} />
      )}
    </>
  );
};
