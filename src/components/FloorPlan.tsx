import React from 'react';
import { Room } from '../types';
import { cn, formatCurrency, formatDisplayPrice, getRoomPrice } from '../lib/utils';
import { motion } from 'motion/react';
import { MapPin, Check, Heart } from 'lucide-react';

interface FloorPlanProps {
  rooms: Room[];
  buildingMap: { [roomId: string]: { x: number; y: number; lx?: number; ly?: number; ux?: number; uy?: number } };
  onRoomClick: (room: Room) => void;
  selectedRooms: Room[];
  backgroundUrl?: string;
  underlayUrl?: string;
  fallbackUrl?: string;
  projectName: string;
}

export const FloorPlan: React.FC<FloorPlanProps> = ({ 
  rooms, 
  buildingMap, 
  onRoomClick, 
  selectedRooms,
  backgroundUrl,
  underlayUrl,
  fallbackUrl,
  projectName
}) => {
  const [imgError, setImgError] = React.useState(false);

  return (
    <div className="relative w-full h-full bg-transparent flex flex-col">
      <div className="flex-1 relative overflow-hidden flex items-center justify-center p-4">
        <div className="relative inline-block">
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
            className="max-h-[80vh] w-auto block"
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
          
          {/* Dots & Labels Overlay */}
          <div className="absolute inset-0">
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
                      transform: 'translate(-50%, -50%)'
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
                        transform: 'translate(-50%, -50%)'
                      }}
                    >
                      <div className="px-2 py-1 bg-black/45 backdrop-blur-[2px] text-white rounded-lg whitespace-nowrap flex flex-col items-center shadow-xl border border-white/10 transition-transform active:scale-95 pointer-events-auto cursor-pointer" onClick={() => onRoomClick(room)}>
                        <span className="text-[9px] font-black leading-tight tracking-wide">{room.Room}</span>
                        <span className="text-[7px] font-bold text-[#c9a84c] leading-none uppercase mt-0.5">{formatDisplayPrice(getRoomPrice(room))}</span>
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
    </div>
  );
};

const LegendItem: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <div className="flex items-center gap-2">
    <div className={cn("w-6 h-6 rounded-full", color)} />
    <span className="text-xs font-semibold text-slate-600">{label}</span>
  </div>
);
