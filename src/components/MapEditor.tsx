import React, { useState, useMemo } from 'react';
import { Room } from '../types';
import { ChevronLeft, Save, Copy, Target, Crosshair, Eye } from 'lucide-react';
import { cn, APP_CACHE_BUSTER } from '../lib/utils';
import { RoomDetailsModal } from './RoomDetailsModal';

interface MapEditorProps {
  rooms: Room[];
  selectedBuilding: string;
  selectedFloor: string;
  activeProject: 'loveit' | 'lumina';
  onBack: () => void;
  onFloorChange: (floor: string) => void;
}

export const MapEditor: React.FC<MapEditorProps> = ({ 
  rooms, 
  selectedBuilding, 
  selectedFloor, 
  activeProject,
  onBack, 
  onFloorChange 
}) => {
  const [coords, setCoords] = useState<Record<string, { x: number; y: number; lx?: number; ly?: number; ux?: number; uy?: number }>>({});
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [previewRoom, setPreviewRoom] = useState<Room | null>(null);
  const [mappingMode, setMappingMode] = useState<'floor-dot' | 'floor-label'>('floor-dot');

  // Filter rooms for current context
  const floorRooms = useMemo(() => {
    // ... exactly the same filter logic ...
    if (activeProject === 'lumina') {
      return rooms.filter(r => {
        const p = String(r.Project || '').toUpperCase();
        const b = String(r.Building || '').toUpperCase().trim();
        const room = String(r.Room || '').toUpperCase();
        
        const isLumina = p.includes('LUMINA') || 
                         b.includes('LUMINA') || 
                         b === 'HOUSE' || 
                         room.startsWith('L');
        
        // Logical fallback: if it doesn't look like a LOVEIT building, and we are in Lumina view
        const isLoveitBuilding = ['A', 'B', 'C', 'D'].includes(b) || (b.length === 1 && b >= 'A' && b <= 'D') || b.startsWith('BUILDING ');
        
        return isLumina || !isLoveitBuilding;
      });
    }
    return rooms.filter(r => {
      const b = (selectedBuilding.match(/[A-D]/i)?.[0] || selectedBuilding).toUpperCase();
      const rb = String(r.Building || '').toUpperCase();
      return (rb === b || rb === `BUILDING ${b}`) && String(r.Floor) === String(selectedFloor);
    });
  }, [rooms, selectedBuilding, selectedFloor, activeProject]);

  // Auto-select first room
  React.useEffect(() => {
    if (floorRooms.length > 0 && !activeRoom) {
      setActiveRoom(floorRooms[0].Room);
    }
  }, [floorRooms, activeRoom]);

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeRoom) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2));
    const y = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2));

    const currentCoords = coords[activeRoom] || { x: 0, y: 0 };
    let newRoomCoords = { ...currentCoords };

    if (mappingMode === 'floor-dot') {
      newRoomCoords = { ...newRoomCoords, x, y };
    } else {
      newRoomCoords = { ...newRoomCoords, lx: x, ly: y };
    }

    const newCoords = {
      ...coords,
      [activeRoom]: newRoomCoords
    };
    
    setCoords(newCoords);

    // Only auto-advance if we just set the main dot
    if (mappingMode === 'floor-dot') {
      const nextRoom = floorRooms.find(r => !coords[r.Room]);
      if (nextRoom) {
        setActiveRoom(nextRoom.Room);
      }
    }
  };

  const copyToClipboard = () => {
    const json = JSON.stringify(coords, null, 2);
    navigator.clipboard.writeText(json);
    setShowConfirm(false);
    alert('SUCCESS: Coordinates JSON copied! Paste this into constants.ts');
  };

  const getRoomPreview = (room: Room) => {
    const roomType = String(room.Type || '').trim();
    const isBuildingA = String(room.Building).toUpperCase().includes('A');
    
    if (isBuildingA) {
      if (roomType.includes('TYPE 001') || roomType.includes('TYPE001')) return "/T/TA001.jpg";
      if (roomType.includes('TYPE 002') || roomType.includes('TYPE002')) return "/T/TA002.jpg";
      if (roomType.includes('TYPE 003') || roomType.includes('TYPE003')) return "/T/TA003.jpg";
      if (roomType.includes('TYPE 004') || roomType.includes('TYPE004')) return "/T/TA004.jpg";
      if (roomType.includes('TYPE 005') || roomType.includes('TYPE005')) return "/T/TA005.jpg";
      if (roomType.includes('TYPE 006') || roomType.includes('TYPE006')) return "/T/TA006.jpg";
      if (roomType.includes('TYPE 007') || roomType.includes('TYPE007')) return "/T/TA007.jpg";
      if (roomType.includes('TYPE 008') || roomType.includes('TYPE008')) return "/T/TA008.jpg";
      if (roomType.includes('TYPE 009') || roomType.includes('TYPE009')) return "/T/TA009.jpg";
      if (roomType.includes('TYPE 010') || roomType.includes('TYPE010')) return "/T/TA010.jpg";
    }

    if (String(room.Building).toUpperCase().includes('B')) {
      if (roomType.includes('TYPE 001') || roomType.includes('TYPE001')) return "/T/TB001.jpg";
      if (roomType.includes('TYPE 002') || roomType.includes('TYPE002')) return "/T/TB002.jpg";
      if (roomType.includes('TYPE 003') || roomType.includes('TYPE003')) return "/T/TB001.jpg";
      if (roomType.includes('TYPE 004') || roomType.includes('TYPE004')) return "/T/TB004.jpg";
      if (roomType.includes('TYPE 005') || roomType.includes('TYPE005')) return "/T/TB005.jpg";
      if (roomType.includes('TYPE 006') || roomType.includes('TYPE006')) return "/T/TB006.jpg";
      if (roomType.includes('TYPE 007') || roomType.includes('TYPE007')) return "/T/TB007.jpg";
      if (roomType.includes('TYPE 008') || roomType.includes('TYPE008')) return "/T/TB008.jpg";
      if (roomType.includes('TYPE 009') || roomType.includes('TYPE009')) return "/T/TB009.jpg";
      if (roomType.includes('TYPE 010') || roomType.includes('TYPE010')) return "/T/TB011.jpg";
    }
    return "plan.jpg";
  };

  const backgroundUrl = (() => {
    if (activeProject === 'lumina') return "/LUMINA/Lumina.jpg";
    
    const b = (selectedBuilding.match(/[A-D]/i)?.[0] || selectedBuilding).toUpperCase();
    const floorNum = parseInt(selectedFloor);
    
    if (b === 'B') {
      if (floorNum === 1) return `/BP1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/BP2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/BP38.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === 'C') {
      return `/CP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === 'D') {
      return `/DP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === 'A') {
      if (floorNum === 1) return `/PA1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/PA2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/PA38.jpg?v=${APP_CACHE_BUSTER}`;
    }

    if (selectedFloor === 'ALL') return "/Love it building.png";
    
    const prefix = b === 'A' ? 'AF' : (b === 'B' ? 'BF' : (b === 'C' ? 'CF' : 'DF'));
    return `/BUL-${b}/${prefix}${selectedFloor}.jpg`;
  })();

  const underlayUrl = (() => {
    const b = (selectedBuilding.match(/[A-D]/i)?.[0] || selectedBuilding).toUpperCase();
    const f = parseInt(selectedFloor);
    if (b === 'B') return `/BP3.jpg?v=${APP_CACHE_BUSTER}`;
    if (b === 'C') {
      if (f === 1) return `/CP1-1.jpg?v=${APP_CACHE_BUSTER}`;
      return `/CP3.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === 'D') return `/DP3.jpg?v=${APP_CACHE_BUSTER}`;
    if (b === 'A') {
      if (f === 1) return `/PA1.jpg?v=${APP_CACHE_BUSTER}`;
      return `/BUL-A/AF1-1.jpg`;
    }
    return undefined;
  })();

  const currentImageUrl = backgroundUrl;

  return (
    <div className="flex flex-col h-full bg-slate-50 text-slate-900 border-none">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white z-30">
        <div className="flex items-center gap-6">
          <button onClick={onBack} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50 rounded-xl transition-colors text-slate-500 font-bold uppercase text-[10px]">
            <ChevronLeft size={16} /> Exit Editor
          </button>
          
          <div>
            <h2 className="text-xl font-black uppercase tracking-tighter text-[#c9a84c]">
              {activeProject === 'lumina' ? 'Lumina Mapper' : `Mapper: Building ${selectedBuilding}`}
            </h2>
          </div>
          
          {activeProject !== 'lumina' && (
            <div className="flex gap-1 ml-4 border-l border-slate-200 pl-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((f, idx) => (
                <button
                  key={`mapeditor-floor-${idx}-${f}`}
                  onClick={() => onFloorChange(f.toString())}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-black transition-all",
                    selectedFloor === f.toString() 
                      ? "bg-[#c9a84c] text-black shadow-lg" 
                      : "bg-slate-100 text-slate-400 hover:bg-slate-200"
                  )}
                >
                  {f}F
                </button>
              ))}
            </div>
          )}
        </div>
        
        <button 
          onClick={() => setShowConfirm(true)}
          className="flex items-center gap-2 px-8 py-3 bg-black text-[#c9a84c] rounded-2xl font-black text-xs uppercase hover:bg-slate-900 transition-all shadow-xl"
        >
          <Save size={14} />
          Export Coordinates
        </button>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Room Navigator */}
        <div className="w-80 border-r border-slate-200 bg-white flex flex-col">
          <div className="p-6 border-b border-slate-100">
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl mb-4">
               <button 
                 onClick={() => setMappingMode('floor-dot')}
                 className={cn("flex-1 py-2 rounded-lg text-[11px] font-black uppercase transition-all", mappingMode === 'floor-dot' ? "bg-white text-black shadow-sm" : "text-slate-400 hover:text-slate-600")}
               >
                 Set Dot
               </button>
               <button 
                 onClick={() => setMappingMode('floor-label')}
                 className={cn("flex-1 py-2 rounded-lg text-[11px] font-black uppercase transition-all", mappingMode === 'floor-label' ? "bg-white text-black shadow-sm" : "text-slate-400 hover:text-slate-600")}
               >
                 Set Label
               </button>
            </div>
            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Mapping Progress</h3>
            <div className="flex items-end justify-between">
              <span className="text-2xl font-black text-slate-900 leading-none">{Object.keys(coords).length}</span>
              <span className="text-[10px] font-bold text-slate-400">OF {floorRooms.length} ROOMS</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full mt-4 overflow-hidden">
              <div 
                className="h-full bg-[#c9a84c] transition-all duration-500" 
                style={{ width: `${(Object.keys(coords).length / (floorRooms.length || 1)) * 100}%` }}
              />
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {floorRooms.map((room, idx) => (
              <div
                key={`mapeditor-unit-${room.Project}-${room.Building}-${room.Floor}-${room.Room}-${idx}`}
                onClick={() => setActiveRoom(room.Room)}
                className={cn(
                  "w-full flex items-center justify-between p-4 rounded-2xl border transition-all cursor-pointer",
                  activeRoom === room.Room 
                    ? "bg-[#c9a84c] border-[#c9a84c] text-black shadow-md ring-2 ring-[#c9a84c]/20" 
                    : "bg-white border-slate-100 text-slate-500 hover:border-slate-300"
                )}
              >
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold",
                    coords[room.Room] ? "bg-black text-[#c9a84c]" : "bg-slate-100 text-slate-400"
                  )}>
                    {coords[room.Room] ? "✓" : "•"}
                  </div>
                  <span className="text-sm font-black uppercase">{room.Room}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewRoom(room);
                    }}
                    className="p-2 hover:bg-black/5 rounded-full text-slate-400 hover:text-[#c9a84c] transition-colors"
                    title="View Unit Plan"
                  >
                    <Eye size={14} />
                  </button>
                  {coords[room.Room] && (
                    <div className="text-[9px] font-black text-black/40 flex flex-col items-end">
                      <span>D: {coords[room.Room].x}, {coords[room.Room].y}</span>
                      {coords[room.Room].lx !== undefined && <span>L: {coords[room.Room].lx}, {coords[room.Room].ly}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Drawing Workspace */}
        <div className="flex-1 relative bg-[#f8fafc] flex items-center justify-center overflow-auto p-12">
          {activeRoom && (
            <div className="absolute top-8 z-20 flex gap-2">
              <div className="bg-black/90 backdrop-blur-xl px-6 py-3 rounded-full border border-white/10 shadow-2xl flex items-center gap-3">
                <Target className="text-[#c9a84c] animate-pulse" size={18} />
                  <span className="text-sm font-black uppercase text-white tracking-widest">
                    Set {mappingMode === 'floor-dot' ? 'Location Dot' : 'Label Position'} for {activeRoom}
                  </span>
                </div>
              </div>
            )}

          <div 
            className="relative cursor-crosshair group shadow-[0_0_100px_rgba(0,0,0,0.1)] rounded-[2.5rem] bg-white p-2"
            onClick={handleImageClick}
          >
            {underlayUrl && (
              <img 
                src={underlayUrl} 
                alt="Background Layer" 
                className="absolute inset-2 w-[calc(100%-1rem)] h-[calc(100%-1rem)] rounded-[2rem] object-contain pointer-events-none"
                referrerPolicy="no-referrer"
              />
            )}
            <img 
              src={backgroundUrl} 
              alt="Context Image" 
              className="relative max-w-none w-auto h-auto max-h-[80vh] block rounded-[2rem] object-contain"
              onError={(e) => (e.currentTarget.src = "/favicon.jpg")}
            />
            
            {Object.entries(coords).map(([roomId, pos]: [string, any]) => (
              <React.Fragment key={`coord-${roomId}`}>
                {/* Main Anchor Dot */}
                <div
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  className={cn(
                    "absolute flex items-center justify-center -translate-x-1/2 -translate-y-1/2 pointer-events-none",
                    activeRoom === roomId ? "z-30 scale-125" : "z-10"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full border-2 border-white shadow-xl",
                    activeRoom === roomId ? "bg-[#c9a84c] ring-4 ring-[#c9a84c]/30" : "bg-black"
                  )} />
                  {activeRoom === roomId && (
                    <div className="absolute -top-6 whitespace-nowrap bg-black text-white text-[9px] font-black px-2 py-0.5 rounded uppercase tracking-widest">
                     Anchor
                    </div>
                  )}
                </div>

                {/* Label Positioning Callout */}
                {pos.lx !== undefined && pos.ly !== undefined && (
                  <div
                    style={{ left: `${pos.lx}%`, top: `${pos.ly}%` }}
                    className={cn(
                      "absolute flex items-center justify-center -translate-x-1/2 -translate-y-1/2 pointer-events-none",
                      activeRoom === roomId ? "z-30 scale-125" : "z-10"
                    )}
                  >
                     <div className={cn(
                      "flex items-center gap-2 pl-3 pr-1 py-1 border-2 shadow-2xl transition-all duration-300",
                      activeProject === "lumina" ? "rounded-none" : "rounded-full",
                      activeRoom === roomId 
                        ? "bg-[#c9a84c] border-white text-black ring-4 ring-[#c9a84c]/20" 
                        : "bg-black/40 border-white/20 text-white"
                    )}>
                      <span className="text-[10px] font-black uppercase text-inherit">{roomId}</span>
                      <div className="w-4 h-4 rounded-full bg-white flex items-center justify-center">
                        <span className="text-[8px] text-black font-black">L</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Connecting Line (Auto Generated) */}
                {pos.lx !== undefined && pos.ly !== undefined && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                    <line 
                      x1={`${pos.x}%`} y1={`${pos.y}%`} 
                      x2={`${pos.lx}%`} y2={`${pos.ly}%`} 
                      stroke={activeRoom === roomId ? "#c9a84c" : "#000"} 
                      strokeWidth={activeRoom === roomId ? "5" : "3"} 
                      strokeDasharray={activeRoom === roomId ? "8 4" : "4 4"}
                      className="opacity-50"
                    />
                  </svg>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md px-6">
          <div className="bg-white border border-slate-200 p-10 rounded-[3rem] max-w-md w-full text-center shadow-2xl">
            <h3 className="text-3xl font-black uppercase tracking-tighter mb-4 text-slate-900 border-none">Export JSON</h3>
            <p className="text-sm text-slate-400 font-bold mb-10 leading-relaxed uppercase tracking-wider">
              Ready to commit mapping for {Object.keys(coords).length} units?
            </p>
            <div className="flex flex-col gap-4">
              <button 
                onClick={copyToClipboard}
                className="w-full py-5 bg-[#c9a84c] text-black rounded-3xl font-black text-sm uppercase hover:shadow-2xl transition-all"
              >
                Copy JSON to Clipboard
              </button>
              <button 
                onClick={() => setShowConfirm(false)}
                className="w-full py-5 bg-slate-100 text-slate-500 rounded-3xl font-black text-sm uppercase hover:bg-slate-200 transition-all"
              >
                Back to Mapping
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room Details Preview */}
      <RoomDetailsModal 
        room={previewRoom}
        onClose={() => setPreviewRoom(null)}
        onUpdateStatus={() => {}}
        isLoggedIn={false}
        buildingMap={coords as any}
      />
    </div>
  );
};
