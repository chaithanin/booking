import React from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from '../lib/utils';

/**
 * เปิดรูปแผนผังเต็มจอ
 *
 * แผนผังบนหน้าจองถูกย่อให้พอดีกรอบเสมอ บนจอเล็กจึงอ่านเลขห้องไม่ออก และบนจอใหญ่
 * ก็ยังเล็กกว่าที่ควรเพราะต้องเผื่อส่วนอื่นของหน้า การเปิดเต็มจอให้ดูรายละเอียดได้
 * โดยไม่ต้องเปลี่ยนหน้า
 *
 * - กด Esc หรือคลิกพื้นหลัง = ปิด
 * - คลิกที่รูป = สลับระหว่างพอดีจอกับขนาดเต็มแล้วเลื่อนดู (จอเล็กต้องซูมถึงจะอ่านออก)
 * - ล็อกการเลื่อนหน้าหลังไว้ขณะเปิด ไม่งั้นเลื่อนรูปแล้วหน้าข้างหลังเลื่อนตาม
 */
export interface ImageLightboxProps {
  open: boolean;
  onClose: () => void;
  src?: string;
  /** รูปแบบห้องที่ซ้อนอยู่ใต้แผนผัง — วางทับให้ตรงกันเหมือนในหน้าจอง */
  underlaySrc?: string;
  title?: string;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ open, onClose, src, underlaySrc, title }) => {
  const [zoomed, setZoomed] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setZoomed(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Floor plan'}
      className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-sm flex flex-col"
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3 shrink-0">
        <div className="text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] text-white/70 truncate">
          {title}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); setZoomed((z) => !z); }}
            className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-white transition-colors hover:bg-white/20"
          >
            {zoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
            {zoomed ? 'พอดีจอ' : 'ขยาย'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            aria-label="ปิด"
            className="rounded-xl border border-white/20 bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div
        className={cn('flex-1 min-h-0 px-4 pb-4 sm:px-6 sm:pb-6', zoomed ? 'overflow-auto' : 'overflow-hidden flex items-center justify-center')}
        onClick={(e) => e.stopPropagation()}
      >
        {/* กล่องย่อตามรูป เพื่อให้รูปที่ซ้อนอยู่ทับตรงกันพอดีเหมือนในหน้าจอง */}
        <div className={cn('relative inline-block', zoomed ? '' : 'max-w-full max-h-full')}>
          {underlaySrc && (
            <img
              src={underlaySrc}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
              referrerPolicy="no-referrer"
            />
          )}
          <img
            src={src}
            alt={title ?? 'Floor plan'}
            onClick={() => setZoomed((z) => !z)}
            className={cn('relative block select-none', zoomed ? 'max-w-none w-auto cursor-zoom-out' : 'max-w-full max-h-full w-auto h-auto object-contain cursor-zoom-in')}
            style={zoomed ? { width: 'min(3000px, 200vw)' } : undefined}
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    </div>
  );
};
