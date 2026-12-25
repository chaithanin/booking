import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PlanShape } from '../../services/projects';
import { STATUS_COLORS, unifiedStatusOf } from '../../services/projects';
import type { Room } from '../../types';
import { cn, formatCurrency } from '../../lib/utils';

/**
 * แปลนชั้นแบบคลิกได้ — วาดพื้นที่ห้อง (rect/polygon) ทับรูปแปลน ระบายสีตามสถานะห้องแบบเรียลไทม์
 * ใช้ทั้งหน้าขาย (คลิกห้อง → รายละเอียด/จอง) และหน้าจัดการ (โหมด editor วาดพื้นที่)
 */
export interface ClickableFloorPlanProps {
  imageUrl: string;
  shapes: PlanShape[];
  rooms: Room[];
  /** ห้องที่ถูกเลือกอยู่ (ไฮไลต์) */
  selectedRooms?: string[];
  onRoomClick?: (room: Room | null, shape: PlanShape) => void;
  /** โหมดแก้ไข: รับ event พิกัดเป็นเปอร์เซ็นต์ */
  editor?: {
    tool: 'select' | 'rect' | 'polygon';
    activeId: string | null;
    draft: { x: number; y: number }[];
    onPointerDown: (p: { x: number; y: number }, shapeId: string | null) => void;
    onPointerMove: (p: { x: number; y: number }) => void;
    onPointerUp: (p: { x: number; y: number }) => void;
    onDoubleClick: (p: { x: number; y: number }) => void;
  };
  showLabels?: boolean;
  className?: string;
  /** อัตราส่วนความสูง/กว้างของรูป (ถ้ารู้แล้ว) */
  aspect?: number;
  onImageLoad?: (size: { width: number; height: number }) => void;
}

const pct = (n: number) => `${n}%`;

export const shapeCenter = (s: PlanShape) => {
  if (s.label) return s.label;
  if (s.type === 'rect') return { x: (s.points[0].x + s.points[1].x) / 2, y: (s.points[0].y + s.points[1].y) / 2 };
  const n = s.points.length || 1;
  return { x: s.points.reduce((a, p) => a + p.x, 0) / n, y: s.points.reduce((a, p) => a + p.y, 0) / n };
};

export const ClickableFloorPlan: React.FC<ClickableFloorPlanProps> = ({ imageUrl, shapes, rooms, selectedRooms = [], onRoomClick, editor, showLabels = true, className, aspect, onImageLoad }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number | null>(aspect ?? null);
  const [hover, setHover] = useState<string | null>(null);
  const roomMap = useMemo(() => {
    const m = new Map<string, Room>();
    for (const r of rooms) m.set(String(r.Room || '').toUpperCase(), r);
    return m;
  }, [rooms]);
  useEffect(() => { if (aspect) setRatio(aspect); }, [aspect]);

  const toPct = (e: React.PointerEvent | React.MouseEvent) => {
    const el = ref.current;
    if (!el) return { x: 0, y: 0 };
    const b = el.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - b.left) / b.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - b.top) / b.height) * 100)) };
  };
  const hitShape = (target: EventTarget | null) => (target instanceof Element ? target.closest('[data-shape-id]')?.getAttribute('data-shape-id') ?? null : null);

  const colorFor = (s: PlanShape) => {
    const room = roomMap.get(s.room.toUpperCase());
    if (!room) return { fill: '#cbd5e1', text: '#334155', label: 'Unassigned' };
    return STATUS_COLORS[unifiedStatusOf(room)] ?? STATUS_COLORS.AVAILABLE;
  };

  return (
    <div
      ref={ref}
      className={cn('relative w-full select-none', editor && (editor.tool === 'select' ? 'cursor-default' : 'cursor-crosshair'), className)}
      style={{ aspectRatio: ratio ? `${1} / ${ratio}` : undefined, touchAction: editor ? 'none' : undefined }}
      onPointerDown={editor ? (e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); editor.onPointerDown(toPct(e), hitShape(e.target)); } : undefined}
      onPointerMove={editor ? (e) => editor.onPointerMove(toPct(e)) : undefined}
      onPointerUp={editor ? (e) => editor.onPointerUp(toPct(e)) : undefined}
      onDoubleClick={editor ? (e) => editor.onDoubleClick(toPct(e)) : undefined}
    >
      <img
        src={imageUrl}
        alt="Floor plan"
        draggable={false}
        className="w-full h-auto block rounded-lg bg-white"
        onLoad={(e) => { const img = e.currentTarget; if (img.naturalWidth) { setRatio(img.naturalHeight / img.naturalWidth); onImageLoad?.({ width: img.naturalWidth, height: img.naturalHeight }); } }}
      />
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {shapes.map((s) => {
          const c = colorFor(s);
          const room = roomMap.get(s.room.toUpperCase());
          const selected = selectedRooms.some((r) => r.toUpperCase() === s.room.toUpperCase());
          const active = editor?.activeId === s.id;
          const isHover = hover === s.id;
          const common = {
            'data-shape-id': s.id,
            fill: c.fill,
            fillOpacity: active || selected ? 0.75 : isHover ? 0.6 : 0.42,
            stroke: active ? '#111827' : selected ? '#c9a84c' : '#ffffff',
            strokeWidth: active || selected ? 0.5 : 0.25,
            vectorEffect: 'non-scaling-stroke' as const,
            style: { cursor: editor ? undefined : 'pointer' },
            onMouseEnter: () => setHover(s.id),
            onMouseLeave: () => setHover(null),
            onClick: editor ? undefined : (e: React.MouseEvent) => { e.stopPropagation(); onRoomClick?.(room ?? null, s); },
          };
          return s.type === 'rect'
            ? <rect key={s.id} x={Math.min(s.points[0].x, s.points[1].x)} y={Math.min(s.points[0].y, s.points[1].y)} width={Math.abs(s.points[1].x - s.points[0].x)} height={Math.abs(s.points[1].y - s.points[0].y)} rx={0.3} {...common} />
            : <polygon key={s.id} points={s.points.map((p) => `${p.x},${p.y}`).join(' ')} {...common} />;
        })}
        {editor && editor.draft.length > 0 && (
          editor.tool === 'rect' && editor.draft.length === 2
            ? <rect x={Math.min(editor.draft[0].x, editor.draft[1].x)} y={Math.min(editor.draft[0].y, editor.draft[1].y)} width={Math.abs(editor.draft[1].x - editor.draft[0].x)} height={Math.abs(editor.draft[1].y - editor.draft[0].y)} fill="#c9a84c" fillOpacity={0.35} stroke="#c9a84c" strokeWidth={0.4} vectorEffect="non-scaling-stroke" strokeDasharray="1 0.6" />
            : <>
                <polyline points={editor.draft.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#c9a84c" strokeWidth={0.4} vectorEffect="non-scaling-stroke" strokeDasharray="1 0.6" />
                {editor.draft.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={0.6} fill={i === 0 ? '#111827' : '#c9a84c'} />)}
              </>
        )}
      </svg>
      {showLabels && shapes.map((s) => {
        const c = shapeCenter(s);
        const col = colorFor(s);
        return (
          <div key={`lbl-${s.id}`} className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 px-1 py-px rounded bg-white/90 text-[9px] sm:text-[10px] font-black leading-tight shadow-sm whitespace-nowrap" style={{ left: pct(c.x), top: pct(c.y), color: col.text, border: `1px solid ${col.fill}` }}>
            {s.room || '?'}
          </div>
        );
      })}
    </div>
  );
};

/** การ์ดข้อมูลห้องเมื่อคลิกบนแปลน */
export const UnitPopover: React.FC<{ room: Room | null; shape: PlanShape; onClose: () => void; onDetail?: (room: Room) => void; onBook?: (room: Room) => void; canBook?: boolean }> = ({ room, shape, onClose, onDetail, onBook, canBook }) => {
  const status = room ? unifiedStatusOf(room) : null;
  const color = status ? STATUS_COLORS[status] : null;
  const price = room ? (room.Quota === 'FQ' ? room.PriceFQ : room.Quota === 'TQ' ? room.PriceTQ : room.PriceTC) || room.Price || 0 : 0;
  return (
    <div className="absolute z-20 w-64 rounded-2xl bg-white shadow-2xl border border-slate-200 p-4 text-slate-800" style={{ left: `min(calc(${shapeCenter(shape).x}% + 12px), calc(100% - 17rem))`, top: `min(${shapeCenter(shape).y}%, calc(100% - 15rem))` }} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Unit</div>
          <div className="text-xl font-black font-display leading-none">{shape.room || '—'}</div>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-900 text-lg leading-none" aria-label="Close">×</button>
      </div>
      {room ? (
        <div className="mt-3 space-y-1 text-xs">
          <div className="flex justify-between"><span className="text-slate-500">Status</span><span className="font-black px-2 rounded-full text-white" style={{ background: color?.fill }}>{color?.label}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Type</span><span className="font-bold">{room.Type || '-'}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Size</span><span className="font-bold">{room.Size ? `${room.Size} SQM` : '-'}</span></div>
          {room.View && <div className="flex justify-between"><span className="text-slate-500">View</span><span className="font-bold">{room.View}</span></div>}
          {room.Direction && <div className="flex justify-between"><span className="text-slate-500">Direction</span><span className="font-bold">{room.Direction}</span></div>}
          <div className="flex justify-between"><span className="text-slate-500">Quota</span><span className="font-bold">{room.Quota || '-'}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">{status === 'AVAILABLE' ? 'Price' : 'Price status'}</span><span className="font-black text-[#8a6d1d]">{status !== 'AVAILABLE' ? (color?.label ?? '-') : price ? `${formatCurrency(price)} THB` : '-'}</span></div>
          <div className="flex gap-2 pt-2">
            <button onClick={() => onDetail?.(room)} className="flex-1 py-1.5 rounded-lg border border-slate-300 font-bold text-[11px] hover:bg-slate-50">View Detail</button>
            {canBook && status === 'AVAILABLE' && <button onClick={() => onBook?.(room)} className="flex-1 py-1.5 rounded-lg bg-[#c9a84c] text-black font-black text-[11px] hover:bg-[#b8963e]">Booking</button>}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">No unit with this number in the system yet. Create it in Project Management → Floors.</p>
      )}
    </div>
  );
};
