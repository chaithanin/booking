import React from 'react';
import { X, ZoomIn, ZoomOut, Maximize2, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/utils';
import { useT } from '../i18n';
import { MAX_SCALE, MIN_SCALE, clampOffset, clampScale, distance, fitScale, midpoint, zoomAt, zoomPercent, type Point } from '../lib/zoomPan';

/**
 * เปิดรูปแผนผังเต็มจอ พร้อมซูมเข้า-ออกและลากเลื่อน
 *
 * แผนผังบนหน้าจองถูกย่อให้พอดีกรอบเสมอ เลขห้องกับขนาดห้องบนแผ่นจึงอ่านไม่ออก
 * ต้องซูมถึงจะใช้งานได้จริง โดยเฉพาะจอสัมผัสในสำนักงานขายที่ลูกค้ายืนดูด้วยกัน
 *
 * - ล้อเมาส์ / หุบ-กางสองนิ้ว = ซูมที่จุดที่ชี้ ไม่ใช่ซูมที่กลางจอ (ไม่งั้นรูปหนีจากนิ้ว)
 * - ลาก = เลื่อนดู · ดับเบิลคลิก = สลับพอดีจอ / ขนาดจริง
 * - ปุ่ม + − และ "พอดีจอ" · แป้น + - 0 · Esc ปิด
 * - เลื่อนได้เท่าส่วนที่ล้นกรอบ รูปจึงหลุดออกนอกจอไม่ได้
 */
export interface ImageLightboxProps {
  open: boolean;
  onClose: () => void;
  src?: string;
  /** รูปแบบห้องที่ซ้อนอยู่ใต้แผนผัง — วางทับให้ตรงกันเหมือนในหน้าจอง */
  underlaySrc?: string;
  title?: string;
  /** แกลเลอรี: เลื่อนไปรูปก่อนหน้า / ถัดไป (ไม่ส่งมา = ไม่มีปุ่มลูกศร) และข้อความตำแหน่ง เช่น "3 / 20" */
  onPrev?: () => void;
  onNext?: () => void;
  position?: string;
  /** วางทับบนรูป (พิกัดเป็น % ของรูป) เช่น จุดกดห้องบนแปลน — ย่อ/ขยาย/เลื่อนไปพร้อมรูป */
  overlay?: React.ReactNode;
}

const ZOOM_STEP = 1.3;

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ open, onClose, src, underlaySrc, title, onPrev, onNext, position, overlay }) => {
  const { bi } = useT();
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ width: 0, height: 0 });
  const [natural, setNatural] = React.useState({ width: 0, height: 0 });
  const [scale, setScale] = React.useState(1);
  const [offset, setOffset] = React.useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = React.useState(false);

  const fit = React.useMemo(() => fitScale(natural, box), [natural, box]);

  const reset = React.useCallback(() => {
    setScale(fitScale(natural, box));
    setOffset({ x: 0, y: 0 });
  }, [natural, box]);

  // รูปใหม่หรือกรอบเปลี่ยนขนาด → กลับไปพอดีจอ ไม่ค้างอัตราซูมของรูปก่อนหน้า
  React.useEffect(() => { reset(); }, [reset, src]);

  React.useEffect(() => {
    const el = boxRef.current;
    if (!open || !el) return;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  // ตั้งค่าทั้งสองตัวแยกกัน ไม่เรียก setOffset ซ้อนใน updater ของ setScale
  // เพราะ React เรียก updater ซ้ำได้ (StrictMode) ผลคือ offset ถูกขยับสองรอบและรูปกระโดด
  const apply = React.useCallback((next: number, anchor?: Point) => {
    const s = clampScale(next);
    const a = anchor ?? { x: box.width / 2, y: box.height / 2 };
    setOffset((o) => clampOffset(zoomAt(o, scale, s, a, box), natural, s, box));
    setScale(s);
  }, [box, natural, scale]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key === 'ArrowLeft' && onPrev) { e.preventDefault(); return onPrev(); }
      if (e.key === 'ArrowRight' && onNext) { e.preventDefault(); return onNext(); }
      if (e.key === '+' || e.key === '=') { e.preventDefault(); apply(scale * ZOOM_STEP); }
      if (e.key === '-' || e.key === '_') { e.preventDefault(); apply(scale / ZOOM_STEP); }
      if (e.key === '0') { e.preventDefault(); reset(); }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, apply, reset, scale, onPrev, onNext]);

  // นิ้ว/เมาส์ที่กดอยู่ — เก็บไว้เพื่อแยกว่าลากเลื่อน (หนึ่งจุด) หรือหุบ-กางนิ้ว (สองจุด)
  const pointers = React.useRef(new Map<number, Point>());
  const pinch = React.useRef<{ dist: number; scale: number } | null>(null);
  const localPoint = (e: React.PointerEvent): Point => {
    const r = boxRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, localPoint(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: distance(a, b), scale };
    } else {
      setDragging(true);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    const now = localPoint(e);
    pointers.current.set(e.pointerId, now);

    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = distance(a, b);
      if (pinch.current.dist > 0) apply(pinch.current.scale * (d / pinch.current.dist), midpoint(a, b));
      return;
    }
    setOffset((o) => clampOffset({ x: o.x + (now.x - prev.x), y: o.y + (now.y - prev.y) }, natural, scale, box));
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setDragging(false);
  };

  // ล้อเมาส์ซูมที่ตำแหน่งตัวชี้ — ผูกเองเพราะ React ตั้ง wheel เป็น passive จึง preventDefault ไม่ได้
  React.useEffect(() => {
    const el = boxRef.current;
    if (!open || !el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      apply(scale * (e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [open, apply, scale]);

  if (!open || !src) return null;

  const atFit = Math.abs(scale - fit) < 0.001;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Floor plan'}
      className="fixed inset-0 z-[200] bg-slate-950/95 flex flex-col"
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 shrink-0" onClick={(e) => e.stopPropagation()}>
        <div className="text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] text-white/70 truncate">{title}{position && <span className="ml-3 tabular-nums text-white/40">{position}</span>}</div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ToolButton onClick={() => apply(scale / ZOOM_STEP)} disabled={scale <= MIN_SCALE} label={bi('ซูมออก', 'Zoom out')}><ZoomOut size={16} /></ToolButton>
          <span className="min-w-[58px] text-center text-[11px] font-black tabular-nums text-white/80">{zoomPercent(scale)}</span>
          <ToolButton onClick={() => apply(scale * ZOOM_STEP)} disabled={scale >= MAX_SCALE} label={bi('ซูมเข้า', 'Zoom in')}><ZoomIn size={16} /></ToolButton>
          <ToolButton onClick={reset} disabled={atFit} label={bi('พอดีจอ', 'Fit to screen')}><Maximize2 size={15} /></ToolButton>
          <ToolButton onClick={onClose} label={bi('ปิด', 'Close')}><X size={16} /></ToolButton>
        </div>
      </div>

      <div
        ref={boxRef}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          const r = boxRef.current?.getBoundingClientRect();
          apply(atFit ? 1 : fit, { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) });
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        className={cn('relative flex-1 min-h-0 overflow-hidden touch-none select-none', dragging ? 'cursor-grabbing' : 'cursor-grab')}
      >
        {onPrev && (
          <button type="button" aria-label={bi('รูปก่อนหน้า', 'Previous photo')} onClick={onPrev} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
            className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/20 bg-slate-900/70 p-2.5 text-white hover:bg-slate-800"><ChevronLeft size={20} /></button>
        )}
        {onNext && (
          <button type="button" aria-label={bi('รูปถัดไป', 'Next photo')} onClick={onNext} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/20 bg-slate-900/70 p-2.5 text-white hover:bg-slate-800"><ChevronRight size={20} /></button>
        )}
        {/* กล่องขนาดเท่ารูปจริง แล้วย่อ/ขยายทั้งกล่อง รูปที่ซ้อนกันจึงทับตรงกันทุกอัตราซูม */}
        <div
          className="absolute left-1/2 top-1/2 origin-center"
          style={{
            width: natural.width || undefined,
            height: natural.height || undefined,
            transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: dragging ? undefined : 'transform 120ms ease-out',
          }}
        >
          {underlaySrc && (
            <img src={underlaySrc} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 w-full h-full object-contain" referrerPolicy="no-referrer" />
          )}
          <img
            src={src}
            alt={title ?? 'Floor plan'}
            draggable={false}
            onLoad={(e) => {
              const i = e.currentTarget;
              if (i.naturalWidth && i.naturalHeight) setNatural({ width: i.naturalWidth, height: i.naturalHeight });
            }}
            className="relative block w-full h-full object-contain"
            referrerPolicy="no-referrer"
          />
          {overlay}
        </div>
      </div>

      <div className="shrink-0 px-4 sm:px-6 pb-3 text-center text-[10px] font-bold uppercase tracking-widest text-white/35" onClick={(e) => e.stopPropagation()}>
        {bi('ล้อเมาส์หรือสองนิ้วเพื่อซูม · ลากเพื่อเลื่อน · ดับเบิลคลิกสลับขนาด · Esc ปิด', 'Mouse wheel or two fingers to zoom · drag to pan · double-click to toggle size · Esc to close')}
      </div>
    </div>
  );
};

const ToolButton: React.FC<{ onClick: () => void; disabled?: boolean; label: string; children: React.ReactNode }> = ({ onClick, disabled, label, children }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className="rounded-xl border border-white/20 bg-white/10 p-2 text-white transition-colors hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-white/10"
  >
    {children}
  </button>
);
