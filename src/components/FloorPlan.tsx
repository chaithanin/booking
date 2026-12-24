import React from 'react';
import { Room } from '../types';
import { cn, formatCurrency, formatDisplayPrice, getRoomPrice, isPriceVisible, statusInsteadOfPrice } from '../lib/utils';
import { motion } from 'motion/react';
import { MapPin, Check, Heart, Maximize2 } from 'lucide-react';
import { ImageLightbox } from './ImageLightbox';
import { useT } from '../i18n';

interface FloorPlanProps {
  rooms: Room[];
  buildingMap: { [roomId: string]: { x: number; y: number; lx?: number; ly?: number; ux?: number; uy?: number } };
  onRoomClick: (room: Room) => void;
  selectedRooms: Room[];
  backgroundUrl?: string;
  underlayUrl?: string;
  fallbackUrl?: string;
  projectName: string;
  /**
   * แสดงราคาใต้เลขห้องบนป้ายของแปลนหรือไม่ (ค่าเริ่มต้น แสดง)
   * LOVEIT ปิดไว้ตามที่ผู้ดูแลระบบสั่ง (19 พ.ย. 2026) — ป้ายเหลือแต่เลขห้อง ราคายังดูได้เมื่อกดเข้าไปที่ห้อง
   */
  showPrice?: boolean;
}

export const FloorPlan: React.FC<FloorPlanProps> = ({ 
  rooms, 
  buildingMap, 
  onRoomClick, 
  selectedRooms,
  backgroundUrl,
  underlayUrl,
  fallbackUrl,
  projectName,
  showPrice = true
}) => {
  const { bi } = useT();
  const [imgError, setImgError] = React.useState(false);
  const [zoomOpen, setZoomOpen] = React.useState(false);
  // บนมือถือ/แท็บเล็ต แผนผังกว้าง ๆ (เช่น Marina) จะถูกย่อจนอ่านไม่ออก → บังคับความกว้างขั้นต่ำแล้วให้เลื่อนดูแทน
  const [aspect, setAspect] = React.useState<number | null>(null);
  const [isSmall, setIsSmall] = React.useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches);
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsSmall(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = React.useState(0);
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setContainerWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // ความกว้างแผนผังบนจอเล็ก: อย่างน้อยเท่าพื้นที่ที่มี และแผนผังกว้างมาก (Marina) ขยายให้สูงอย่างน้อย ~240px แล้วเลื่อนซ้าย-ขวา
  const planWidth = isSmall && aspect && containerWidth
    ? Math.max(containerWidth - 16, aspect > 2 ? Math.min(1400, Math.round(240 * aspect)) : 640)
    : undefined;
  const minPlanWidth = planWidth;

  /**
   * จอใหญ่: ต้องจำกัด**ความกว้าง**ด้วย ไม่ใช่แค่ความสูง
   *
   * เดิมตั้งแค่ max-h-[80vh] w-auto แผนผังที่กว้างกว่าสูงจึงได้ความกว้าง = 80vh × สัดส่วน
   * ซึ่งเกินกรอบที่ตั้ง overflow-hidden ไว้ ขอบขวาเลยถูกตัดหายไปเงียบๆ ไม่มีแถบเลื่อนให้รู้
   * เห็นชัดบนจอทีวีแนวนอนของสำนักงานขาย ที่กรอบกว้างกว่าสูงมาก
   *
   * ใช้ความกว้างที่วัดได้จริงเป็น px ไม่ใช้ max-w-full เพราะกล่องแม่เป็น inline-block
   * ที่ย่อตามรูป เปอร์เซ็นต์จึงอ้างกับความกว้างที่ยังไม่รู้ค่า เบราว์เซอร์คำนวณไม่ตรงกัน
   * (ลบ 32 = ระยะขอบ p-4 ของกรอบ ซึ่ง clientWidth นับรวมมาด้วย)
   */
  const fitWidth = !isSmall && containerWidth ? Math.max(1, containerWidth - 32) : undefined;

  return (
    <div className="relative w-full h-full bg-transparent flex flex-col">
      <div ref={containerRef} className="flex-1 relative overflow-auto lg:overflow-hidden flex items-start lg:items-center justify-start lg:justify-center p-2 sm:p-4">
        <div className="relative inline-block" style={planWidth ? { width: `${planWidth}px` } : undefined}>
          {/* Underlay Image (Lower Layer) */}
          {underlayUrl && (
            <motion.img 
              key={`underlay-${underlayUrl}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5 }}
              src={underlayUrl}
              alt="Background Layer"
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
              referrerPolicy="no-referrer"
            />
          )}

          {/* Plan Image (Upper Layer) */}
          <motion.img 
            key={backgroundUrl}
            initial={{ opacity: 0, filter: 'brightness(0.5)' }}
            animate={{ opacity: 1, filter: 'brightness(1)' }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            src={backgroundUrl || "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1000"} 
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (target.src.includes('.jpg') && !target.src.includes('-1.jpg')) {
                target.src = target.src.replace('.jpg', '-1.jpg');
              } else if (target.src.includes('-1.jpg')) {
                target.src = target.src.replace('-1.jpg', '.png');
              } else if (!target.src.includes('LOVE.jpg') && !target.src.includes('Lumina.jpg')) {
                target.src = "/LOVE.jpg";
              } else {
                setImgError(true);
                if (fallbackUrl) {
                  target.src = fallbackUrl;
                  target.onerror = null; // Prevent infinite loop
                }
              }
            }}
            alt="Floor Plan" 
            onLoad={(e) => { const img = e.currentTarget; if (img.naturalWidth && img.naturalHeight) setAspect(img.naturalWidth / img.naturalHeight); }}
            onClick={() => setZoomOpen(true)}
            className={cn("block cursor-zoom-in", minPlanWidth ? "h-auto max-h-none max-w-none" : "max-h-[80vh] w-auto h-auto")}
            style={minPlanWidth ? { width: `${minPlanWidth}px` } : fitWidth ? { maxWidth: `${fitWidth}px` } : undefined}
            referrerPolicy="no-referrer"
          />
          
          {imgError && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="bg-white/80 backdrop-blur-md px-4 py-2 rounded-2xl border border-slate-200 shadow-xl">
                <p className="text-[10px] font-black uppercase text-[#c9a84c] tracking-widest">Image Content Not Found</p>
                <p className="text-[8px] text-slate-400 font-bold mt-1 text-center">Path: {backgroundUrl}</p>
              </div>
            </div>
          )}
          
          {/* Dots & Labels Overlay — ปล่อยคลิกที่ว่างทะลุไปถึงรูป เพื่อให้กดเปิดเต็มจอได้
              หมุดห้องกับป้ายราคาตั้ง pointer-events-auto ไว้เองแล้ว จึงยังกดได้ตามเดิม */}
          <div className="absolute inset-0 pointer-events-none">
            <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
              {rooms.map((room, idx) => {
                const normalize = (id: string) => id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                const roomKey = normalize(room.Room);
                let coords = buildingMap[room.Room];
                if (!coords) {
                   const match = Object.entries(buildingMap).find(([key]) => {
                    const k = normalize(key);
                    if (k === roomKey) return true;
                    const kNum = k.replace(/[^0-9]/g, '');
                    const rNum = roomKey.replace(/[^0-9]/g, '');
                    return (kNum && rNum && kNum === rNum);
                  });
                  if (match) coords = match[1];
                }
                
                if (!coords || coords.lx === undefined || projectName === "LUMINA PROJECT") return null;
 
                return (
                  <line 
                    key={`floorplan-line-${room.Project}-${room.Building}-${room.Floor}-${room.Room}-${idx}`}
                    x1={`${coords.x}%`} y1={`${coords.y}%`}
                    x2={`${coords.lx}%`} y2={`${coords.ly}%`}
                    stroke="#000"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    className="opacity-40"
                  />
                );
              })}
            </svg>

            {rooms.map((room, idx) => {
              const normalize = (id: string) => id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
              const roomKey = normalize(room.Room);
              
              let coords = buildingMap[room.Room];
              if (!coords) {
                const match = Object.entries(buildingMap).find(([key]) => {
                  const k = normalize(key);
                  if (k === roomKey) return true;
                  const kNum = k.replace(/[^0-9]/g, '');
                  const rNum = roomKey.replace(/[^0-9]/g, '');
                  return (kNum && rNum && kNum === rNum);
                });
                if (match) coords = match[1];
              }
              
              if (!coords) return null;

              const isSelected = selectedRooms.find(r => normalize(r.Room) === roomKey);
              const hasLabelOffset = coords.lx !== undefined && coords.ly !== undefined;

              return (
                <React.Fragment key={`floorplan-room-${room.Project}-${room.Building}-${room.Floor}-${room.Room}-${idx}`}>
                  {/* The Anchor Point (Dot) */}
                  <div 
                    className="absolute z-0"
                    style={{ 
                      left: `${coords.x}%`, 
                      top: `${coords.y}%`,
                      transform: `translate(-50%, -50%)${isSmall ? ' scale(0.72)' : ''}`
                    }}
                  >
                    <button
                      onClick={() => onRoomClick(room)}
                      className={cn(
                        "room-dot pointer-events-auto transition-all duration-300 relative flex items-center justify-center text-white",
                        isSelected ? "ring-4 ring-white scale-125 z-10" : "border-2 border-white/50 shadow-md",
                        (String(room.Type || '').toLowerCase().trim() === 'robby' || String(room.Type || '').toLowerCase().trim() === 'lobby') ? "bg-slate-400 shadow-[0_0_6px_#94a3b8]" : room.Status.replace(' ', '_'),
                        projectName === "LUMINA PROJECT" ? "rounded-none w-6 h-6" : ""
                      )}
                    >
                      <span className="room-dot-label flex items-center justify-center w-full h-full">
                        {isSelected ? (
                          projectName !== "LUMINA PROJECT" ? (
                            <Heart size={14} fill="#ef4444" className="text-rose-500" />
                          ) : (
                            <Check size={12} strokeWidth={4} />
                          )
                        ) : null}
                      </span>
                    </button>
                  </div>

                  {/* The Label (Callout) */}
                  {projectName !== "LUMINA PROJECT" && (
                    <div 
                      className="absolute group z-10 pointer-events-none"
                      style={{ 
                        left: `${hasLabelOffset ? coords.lx : coords.x}%`, 
                        top: `${hasLabelOffset ? coords.ly : (coords.y + 2)}%`,
                        transform: `translate(-50%, -50%)${isSmall ? ' scale(0.72)' : ''}`
                      }}
                    >
                      <div className="px-2 py-1 bg-black/45 backdrop-blur-[2px] text-white rounded-lg whitespace-nowrap flex flex-col items-center shadow-xl border border-white/10 transition-transform active:scale-95 pointer-events-auto cursor-pointer" onClick={() => onRoomClick(room)}>
                        <span className="text-[9px] font-black leading-tight tracking-wide">{room.Room}</span>
                        {showPrice && (
                          <span className="text-[7px] font-bold text-[#c9a84c] leading-none uppercase mt-0.5">
                            {isPriceVisible(room) ? formatDisplayPrice(getRoomPrice(room)) : statusInsteadOfPrice(room)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>
      
      {/* Zoom / Info Bar */}
      <div className="absolute bottom-4 left-4 flex items-center gap-4 bg-white/80 backdrop-blur-md px-4 py-2 rounded-xl border border-slate-200">
        <div className="text-[10px] font-bold text-[#c9a84c] uppercase tracking-widest">{projectName}</div>
      </div>

      {/* บอกให้รู้ว่ากดดูเต็มจอได้ ไม่ต้องเดาเอาเองว่ารูปกดได้ */}
      <button
        onClick={() => setZoomOpen(true)}
        aria-label={bi('ดูแผนผังเต็มจอ', 'View plan full screen')}
        className="absolute bottom-4 right-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 backdrop-blur-md transition-colors hover:text-[#c9a84c]"
      >
        <Maximize2 size={13} />
        {bi('เต็มจอ', 'Full screen')}
      </button>

      <ImageLightbox
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        src={backgroundUrl}
        underlaySrc={underlayUrl}
        title={projectName}
      />
    </div>
  );
};

const LegendItem: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <div className="flex items-center gap-2">
    <div className={cn("w-6 h-6 rounded-full", color)} />
    <span className="text-xs font-semibold text-slate-600">{label}</span>
  </div>
);
