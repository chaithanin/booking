import React, { useMemo, useState } from 'react';
import { Room } from '../types';
import { formatCurrency, formatDisplayPrice, cn, getStatusColor, getRoomPrice, formatRoomType, APP_CACHE_BUSTER, compareRoomCodes } from '../lib/utils';
import { useT } from '../i18n';
import { LayoutGrid, Building2, Layers, Printer } from 'lucide-react';
import { MatrixReport } from './MatrixReport';
import { loveitMatrixPlan } from '../lib/loveitPlans';

interface MatrixViewProps {
  rooms: Room[];
  onRoomClick?: (room: Room) => void;
  onBuildingLocked?: (buildingId: string) => void;
  selectedRooms?: Room[];
  hideHeader?: boolean;
  isOtherProject?: boolean;
  isLoveitProject?: boolean;
  showProjectName?: boolean;
}

export const MatrixView: React.FC<MatrixViewProps> = ({ rooms, onRoomClick, onBuildingLocked, selectedRooms, hideHeader, isOtherProject, isLoveitProject, showProjectName }) => {
  const { t } = useT();
  const displayRooms = useMemo(() => {
    return rooms;
  }, [rooms]);

  const buildings = useMemo(() => {
    if (displayRooms.length === 0) return [];
    const bSet = new Set(displayRooms.map(r => {
      const p = String((r as any).Project || '').toUpperCase().trim();
      const b = String(r.Building || '').toUpperCase().trim();
      const roomStr = String(r.Room || '').toUpperCase().trim();
      
      if (showProjectName) {
        const cleanB = b.startsWith('BUILDING ') ? b.replace('BUILDING ', '') : b;
        const cleanP = p || 'UNKNOWN PROJECT';
        return `${cleanP} - BUILDING ${cleanB}`;
      }
      
      if (isOtherProject) {
        const name = p || b;
        return name.startsWith('BUILDING ') ? name.replace('BUILDING ', '') : name;
      }
      
      const isLoveit = ['A', 'B', 'C', 'D'].includes(b) || b.startsWith('BUILDING A') || b.startsWith('BUILDING B') || b.startsWith('BUILDING C') || b.startsWith('BUILDING D');
      const isLumina = p.includes('LUMINA') || b.includes('LUMINA') || b === 'HOUSE' || roomStr.startsWith('L');
      const isOlympus = p.includes('OLYMPUS') || p.includes('OPL');
      const isHarmonia = p.includes('HARMONIA') || p.includes('HAR');
      const isCgt = p.includes('TOWER') || p.includes('CGT');
      
      if (!isLoveit && !isLumina && !isOlympus && !isHarmonia && !isCgt) {
        // It's an other project
        const name = p || b;
        return name.startsWith('BUILDING ') ? name.replace('BUILDING ', '') : name;
      }
      
      return b.startsWith('BUILDING ') ? b.replace('BUILDING ', '') : b;
    }));
    let sorted = Array.from(bSet).sort((a: string, b: string) => {
      if (showProjectName) {
        return a.localeCompare(b);
      }
      if (a === '' || a === 'F') return 1;
      if (b === '' || b === 'F') return -1;
      
      const order = ['A', 'B', 'HOUSE', 'LUMINA'];
      const indexA = order.indexOf(a);
      const indexB = order.indexOf(b);
      
      if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      if (indexA !== -1) return -1;
      if (indexB !== -1) return 1;
      
      return a.localeCompare(b);
    });

    if (!isOtherProject) {
      // In LOVEIT, only show A and B in Matrix View. But for other non-other projects (like olympus), show all.
      // So let's check if there are A or B, if not, it's likely olympus and we shouldn't filter.
      // Or safer: filter out C and D specifically if they exist and are LOVEIT buildings.
      sorted = sorted.filter(b => !(b === 'HOUSE')); 
    }

    return sorted;
  }, [displayRooms, isOtherProject]);

  return (
    <>
      {/* The Report for printing is hidden on screen and visible during print. */}
      {/* We only render it if we're not hiding headers (which means we're in the main view) */}
      {!hideHeader && (
        <div className="hidden print:block w-full">
          <MatrixReport rooms={displayRooms} isLoveitProject={isLoveitProject} />
        </div>
      )}

      <div className={cn("space-y-2 pb-4 min-h-full print:hidden", !hideHeader && "p-1 bg-slate-50")}>
        {!hideHeader && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-2 mb-2">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#c9a84c] rounded-lg">
                <LayoutGrid className="text-black" size={20} />
              </div>
              <div>
                <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight uppercase">Global Map</h2>
                <p className="text-xs text-slate-500 font-medium">All Buildings Occupancy Matrix</p>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-slate-700 transition-colors shadow-sm whitespace-nowrap"
              >
                <Printer size={16} />
                Print Price List & Matrix Report
              </button>
            </div>
          </div>
        )}

        <div className={cn("flex flex-col gap-6", hideHeader && "mt-2")}>
          {buildings.map((buildingId, bIdx) => {
          // Treat it as 'other' ONLY if the MatrixView explicitly says isOtherProject
          // meaning it's the "Other Project" tab.
          const isOther = isOtherProject;

          const buildingRooms = displayRooms.filter(r => {
            const p = String((r as any).Project || '').toUpperCase().trim();
            const b = String(r.Building || '').toUpperCase().trim();
            if (showProjectName) {
              const cleanB = b.startsWith('BUILDING ') ? b.replace('BUILDING ', '') : b;
              const cleanP = p || 'UNKNOWN PROJECT';
              return `${cleanP} - BUILDING ${cleanB}` === buildingId;
            }
            if (isOther) {
              const name = p || b;
              const cleanName = name.startsWith('BUILDING ') ? name.replace('BUILDING ', '') : name;
              return cleanName === buildingId;
            }
            return b === buildingId || b === `BUILDING ${buildingId}`;
          });

          const floors = isOther ? ['ALL'] : Array.from(new Set(buildingRooms.map(r => String(r.Floor)))).sort((a: string, b: string) => parseInt(b) - parseInt(a));

          const isLocked = false;
          return (
            <div key={`matrix-building-${buildingId}-${bIdx}`} className={cn(
              "bg-white rounded-lg border border-slate-200 shadow-sm overflow-x-auto lg:overflow-hidden",
              isLocked && "opacity-60 grayscale bg-slate-100"
            )}>
              {!isOther && !showProjectName && (
                <div className="px-2 py-1 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                  <span className="text-[10px] font-black text-slate-900 uppercase">
                    {['A', 'B', 'C', 'D'].includes(buildingId) ? `Building ${buildingId}` : buildingId}
                  </span>
                  {isLocked && (
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-2">Locked</span>
                  )}
                </div>
              )}
              {showProjectName && (
                <div className="px-3 py-2 border-b border-slate-200 bg-[#1e293b] flex items-center justify-between">
                  <span className="text-[13px] font-black text-white uppercase tracking-wider">
                    {buildingId}
                  </span>
                  {isLocked && (
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-2">Locked</span>
                  )}
                </div>
              )}

              <div className="p-1">
                <div className="space-y-0.5">
                  {floors.map((floor, fIdx) => {
                    const floorRooms = isOther ? [...buildingRooms].sort(compareRoomCodes) : buildingRooms.filter(r => String(r.Floor) === floor).sort(compareRoomCodes);
                    return (
                      <div key={`matrix-floor-${buildingId}-${floor}-${fIdx}`} className="flex gap-1 group items-center">
                        <div className={cn("shrink-0 flex flex-col justify-center items-center py-0.5 rounded bg-slate-50 border border-slate-200 transition-colors group-hover:border-[#c9a84c]/30 p-2 sticky left-0 z-20", isOther ? "w-40 px-2" : "w-9")}>
                          <span className={cn("font-black text-slate-900 text-center break-words w-full", isOther ? "text-[10px] leading-tight" : "text-[10px] md:text-[12px]")}>
                            {isOther ? buildingId : `${floor}F`}
                          </span>
                        </div>
                        <div className={cn("flex-1 flex gap-[1px] md:gap-0.5 py-0.5 w-full", isOther ? "grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 overflow-hidden" : "flex-row flex-nowrap min-w-max lg:min-w-0 lg:overflow-hidden")}>
                          {floorRooms.map((room, idx) => {
                            const isSelected = selectedRooms?.some(r => r.Room === room.Room);
                            return (
                              <button
                                key={`matrix-room-${buildingId}-${floor}-${idx}`}
                                onClick={() => {
                                  if (isLocked) {
                                    onBuildingLocked?.(buildingId);
                                  } else {
                                    onRoomClick?.(room);
                                  }
                                }}
                                title={`${room.Room.startsWith(buildingId) || buildingId.length > 2 ? room.Room : `${buildingId}${room.Room}`} - ${formatRoomType(room.Type)} - ${room.Size || '0'}SQM`}
                                className={cn(
                                  "h-[54px] md:h-[64px] flex-1 rounded-sm border flex flex-col items-center justify-center transition-all relative overflow-hidden min-w-[44px] lg:min-w-0",
                                  isSelected ? "bg-[#c9a84c]/20 border-[#c9a84c] scale-105 shadow-md z-10" :
                                  (String(room.Type || '').toLowerCase().trim() === 'robby' || String(room.Type || '').toLowerCase().trim() === 'lobby') ? "bg-slate-100 border-slate-200" :
                                  room.Status === 'Available' ? "bg-emerald-50 border-emerald-100/50 shadow-sm hover:border-emerald-300" :
                                  room.Status === 'Reserved' ? "bg-orange-100 border-orange-200" :
                                  room.Status === 'Pending' ? "bg-amber-50 border-amber-100/50" :
                                  room.Status === 'Booked' ? "bg-red-600 border-red-700" : "bg-yellow-50 border-yellow-100/50"
                                )}
                              >
                                <div className={cn(
                                  "absolute top-0 left-0 w-full h-1",
                                  getStatusColor(room.Status, room)
                                )} />
                                
                                <span className={cn(
                                  "text-[9px] md:text-[11px] font-black leading-none truncate w-full px-0.5 mt-0.5 text-center",
                                  room.Status === 'Booked' ? "text-white" : 
                                  room.Status === 'Available' ? "text-emerald-900" : "text-slate-900"
                                )}>
                                  {room.Room.startsWith(buildingId) || buildingId.length > 2 ? room.Room : `${buildingId}${room.Room}`}
                                </span>
                                {room.Status === 'Booked' ? (
                                  <span className="text-[10px] md:text-[12px] font-black text-white mt-1 tracking-widest">
                                    {t('SOLD')}
                                  </span>
                                ) : (
                                  <>
                                    <span className={cn("text-[6px] md:text-[7px] mt-[2px] font-black uppercase tracking-tighter truncate w-full px-0.5 text-center leading-none", "text-slate-800")}>
                                      {room.Size ? `${parseFloat(room.Size).toFixed(0)}SQM` : '-'}
                                    </span>
                                    {room.PriceTC && room.PriceFQ ? (
                                      <span className="text-[5px] md:text-[6px] mt-0.5 text-slate-800 font-black uppercase tracking-tighter w-full px-0.5 text-center leading-[1.1] flex flex-col">
                                        <span>{(room.PriceTC / 1000000).toFixed(2)}M TC</span>
                                        <span>{(room.PriceFQ / 1000000).toFixed(2)}M FQ</span>
                                      </span>
                                    ) : (
                                      <span className="text-[6px] md:text-[7px] mt-[2px] text-slate-800 font-black uppercase tracking-tighter truncate w-full px-0.5 text-center leading-none">
                                        {(getRoomPrice(room) / 1000000).toFixed(2)}M {room.Quota ? `${room.Quota}` : ''}
                                      </span>
                                    )}
                                    <span className="text-[5px] md:text-[6px] mt-[2px] text-slate-700 font-bold uppercase tracking-widest truncate w-full px-0.5 text-center leading-none">
                                      {formatRoomType(room.Type)}
                                    </span>
                                  </>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              {buildingId === 'A' && isLoveitProject && (
                <div className="mt-8 flex justify-center items-start gap-4 w-full h-auto p-4 md:h-[600px] mb-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                  <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
                  <img src={loveitMatrixPlan('A')} alt="Building A Plan" className="h-full object-contain" />
                </div>
              )}
              {buildingId === 'B' && isLoveitProject && (
                <div className="mt-8 flex justify-center items-start gap-4 w-full h-auto p-4 md:h-[600px] mb-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                  <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
                  <img src={loveitMatrixPlan('B')} alt="Building B Plan" className="h-full object-contain" />
                </div>
              )}
              {buildingId === 'C' && isLoveitProject && (
                <div className="mt-8 flex justify-center items-start gap-4 w-full h-auto p-4 md:h-[600px] mb-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                  <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
                  <img src={loveitMatrixPlan('C')} alt="Building C Plan" className="h-full object-contain" />
                </div>
              )}
              {buildingId === 'D' && isLoveitProject && (
                <div className="mt-8 flex justify-center items-start gap-4 w-full h-auto p-4 md:h-[600px] mb-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                  <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
                  <img src={loveitMatrixPlan('D')} alt="Building D Plan" className="h-full object-contain" />
                </div>
              )}

            </div>
          );
        })}
      </div>
    </div>
    </>
  );
};
