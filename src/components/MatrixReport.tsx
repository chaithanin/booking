import React, { useMemo, useRef } from 'react';
import { Room } from '../types';
import { formatCurrency, formatDisplayPrice, getRoomPrice, formatRoomType, APP_CACHE_BUSTER } from '../lib/utils';
import { Download, FileText, Printer } from 'lucide-react';
import jsPDF from 'jspdf';
import { toCanvas } from 'html-to-image';
import { loveitMatrixPlan } from '../lib/loveitPlans';

interface MatrixReportProps {
  rooms: Room[];
  onRoomSelect?: (room: Room) => void;
  isAdmin?: boolean;
  isLoveitProject?: boolean;
  /** สิทธิ์ inventory.print — ไม่มี = ไม่แสดงปุ่มพิมพ์ */
  canPrint?: boolean;
  /** สิทธิ์ inventory.download — ไม่มี = ไม่แสดงปุ่มดาวน์โหลด PDF */
  canDownload?: boolean;
}

export const MatrixReport: React.FC<MatrixReportProps> = ({ rooms, onRoomSelect, isAdmin, isLoveitProject, canPrint = true, canDownload = true }) => {
  const [selectedBuilding, setSelectedBuilding] = React.useState<string>('ALL');
  const reportRef = useRef<HTMLDivElement>(null);

  const displayRooms = useMemo(() => {
    return rooms;
  }, [rooms]);

  const buildings = useMemo(() => {
    const bSet = new Set(displayRooms.map(r => {
      const b = String(r.Building || '').toUpperCase().trim();
      return b.startsWith('BUILDING ') ? b.replace('BUILDING ', '') : b;
    }));
    return Array.from(bSet).sort((a: string, b: string) => {
      if (a === '' || a === 'F') return 1;
      if (b === '' || b === 'F') return -1;
      
      const order = ['A', 'B', 'C', 'D'];
      const indexA = order.indexOf(a);
      const indexB = order.indexOf(b);
      
      if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      if (indexA !== -1) return -1;
      if (indexB !== -1) return 1;
      
      return a.localeCompare(b);
    });
  }, [displayRooms]);

  const buildingRooms = useMemo(() => {
    return displayRooms.filter(r => {
      const b = String(r.Building || '').toUpperCase().trim();
      return b === selectedBuilding || b === `BUILDING ${selectedBuilding}`;
    });
  }, [displayRooms, selectedBuilding]);

  // Extract floor metadata
  const floors = useMemo(() => {
    return Array.from(new Set(buildingRooms.map(r => String(r.Floor))))
      .sort((a, b) => parseInt(b as string) - parseInt(a as string));
  }, [buildingRooms]);

  // Extract unit indexes across all floors for this building to form the column headers
  const unitIndexes = useMemo(() => {
    const indexes = new Set<string>();
    buildingRooms.forEach(r => {
      const suffixMatch = r.Room.match(/\d{2}$/); // Assuming last two digits are the unit number
      if (suffixMatch) {
        indexes.add(suffixMatch[0]);
      } else {
        // Fallback for non-standard room numbers
        indexes.add(r.Room);
      }
    });
    return Array.from(indexes).sort();
  }, [buildingRooms]);

  const buildingsToRender = selectedBuilding === 'ALL' 
    ? buildings.filter(b => b === 'A' || b === 'B') 
    : [selectedBuilding];

  const handleDownloadPDF = async () => {
    if (!reportRef.current) return;
    
    // Add a loading class or similar if we want feedback here
    
    try {
      const canvas = await toCanvas(reportRef.current, {
        pixelRatio: 2, // Higher resolution
        backgroundColor: '#ffffff'
      });
      
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('landscape', 'mm', 'a4');
      
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = (pdfHeight - imgHeight * ratio) / 2;
      
      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
      pdf.save(`Matrix_Report_${selectedBuilding}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF', err);
      alert('Failed to generate PDF');
    }
  };

  if (selectedBuilding !== 'ALL' && !buildings.includes(selectedBuilding) && buildings.length > 0) {
    setSelectedBuilding('ALL');
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 relative overflow-hidden print:w-full print:h-full print:overflow-visible print:bg-white">
      {/* Utility Bar */}
      <div className="flex items-center justify-between p-4 bg-white border-b border-slate-200 shadow-sm shrink-0 print:hidden">
        <div className="flex items-center gap-4">
          <div className="p-2 bg-[#c9a84c] rounded-lg">
            <FileText className="text-white" size={20} />
          </div>
          <div>
            <h2 className="text-xl font-display font-black text-slate-900 tracking-tight">Price List & Matrix Report</h2>
            <p className="text-xs text-slate-500 font-medium">Generate printable PDF reports</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex bg-slate-100 rounded-lg p-1 border border-slate-200">
            <button
              onClick={() => setSelectedBuilding('ALL')}
              className={`px-4 py-1.5 rounded-md text-sm font-bold transition-colors ${
                selectedBuilding === 'ALL' 
                  ? 'bg-white text-[#c9a84c] shadow-sm border border-slate-200' 
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200'
              }`}
            >
              ALL
            </button>
            {buildings.map(b => (
              <button
                key={b}
                onClick={() => setSelectedBuilding(b)}
                className={`px-4 py-1.5 rounded-md text-sm font-bold transition-colors ${
                  selectedBuilding === b 
                    ? 'bg-white text-[#c9a84c] shadow-sm border border-slate-200' 
                    : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200'
                }`}
              >
                Building {b}
              </button>
            ))}
          </div>

          {canPrint && (
            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-slate-700 transition-colors shadow-sm whitespace-nowrap"
            >
              <Printer size={16} />
              Print
            </button>
          )}
          {canDownload && (
            <button
              onClick={handleDownloadPDF}
              className="flex items-center gap-2 bg-[#c9a84c] text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-[#b0923e] transition-colors shadow-sm whitespace-nowrap"
            >
              <Download size={16} />
              Download PDF
            </button>
          )}
        </div>
      </div>

      {/* Wrapping scrolling area */}
      <div className="flex-1 overflow-auto p-4 md:p-8 bg-slate-200 flex flex-col items-center gap-8 print:overflow-visible print:bg-white print:p-0 print:block">
        <div ref={reportRef} className="flex flex-col gap-8 print:gap-0">
          {buildingsToRender.map((bToRender, index) => {
            const buildingRooms = displayRooms.filter(r => {
              const b = String(r.Building || '').toUpperCase().trim();
              return b === bToRender || b === `BUILDING ${bToRender}`;
            });

            const floors = Array.from(new Set(buildingRooms.map(r => String(r.Floor))))
              .sort((a, b) => parseInt(b as string) - parseInt(a as string));

            const unitIndexesSet = new Set<string>();
            buildingRooms.forEach(r => {
              const suffixMatch = r.Room.match(/\d{2}$/);
              if (suffixMatch) {
                unitIndexesSet.add(suffixMatch[0]);
              } else {
                unitIndexesSet.add(r.Room);
              }
            });
            const unitIndexes = Array.from(unitIndexesSet).sort();

            return (
              <div 
                key={`report-building-${bToRender}`} 
                className={`p-4 w-full max-w-[1300px] min-h-[800px] print:p-0 print-fit-page ${index !== buildingsToRender.length - 1 ? 'print:break-after-page' : ''}`} 
                style={{ backgroundColor: '#ffffff', color: '#000000', pageBreakAfter: index !== buildingsToRender.length - 1 ? 'always' : 'auto', margin: '0 auto' }} 
              >
                {/* Header section as seen in PDF */}
                <div className="text-center mb-6 relative" style={{ color: '#000000' }}>
                  <div className="flex justify-center mb-4">
                     {isLoveitProject ? (
                       <img src="/LOVE.jpg" alt="LOVE IT" className="h-24 object-contain" />
                     ) : rooms.length > 0 && String(rooms[0].Project || '').toUpperCase().includes('OLYMPUS') ? (
                       <img src="/OPL.jpg" alt="OLYMPUS" className="h-24 object-contain" />
                     ) : rooms.length > 0 && (String(rooms[0].Project || '').toUpperCase().includes('HARMONIA') || String(rooms[0].Project || '').toUpperCase().includes('HAR')) ? (
                       <img src="/HAR.jpg" alt="HARMONIA" className="h-24 object-contain" onError={(e) => {
                         (e.target as HTMLImageElement).src = 'https://placehold.co/100x50/FFF/2b5c3f?text=HAR';
                       }} />
                     ) : rooms.length > 0 && (String(rooms[0].Project || '').toUpperCase().includes('TOWER') || String(rooms[0].Project || '').toUpperCase().includes('CGT')) ? (
                       <img src="/CGT.jpg" alt="CITY GARDEN TOWER" className="h-24 object-contain" onError={(e) => {
                         (e.target as HTMLImageElement).src = 'https://placehold.co/100x50/FFF/000?text=CGT';
                       }} />
                     ) : null}
                  </div>
                  <h2 className="text-xl font-black mb-1" style={{ color: '#e11d48' }}>PRE - SALE LAUNCHING PRICE</h2>
                  <h3 className="text-lg font-black mb-4" style={{ color: '#e11d48' }}>
                    {isLoveitProject ? 'LOVE IT WONG AMAT BEACH' : 'PROJECT'} - BUILDING {bToRender}
                  </h3>
                  <div className="flex items-center justify-between pb-4 mb-2" style={{ borderBottom: '1px solid #000000' }}>
                     <h4 className="font-black text-sm">
                       {isLoveitProject ? 'LOVE IT WONGAMAT BEACH' : 'PROJECT'} PRICELIST AND MATRIX - MONTH OF {new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }).toUpperCase()}
                     </h4>
                     <span className="text-xs" style={{ color: '#6b7280' }}>Updated on {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </div>
                </div>

                {/* Color Reference */}
                <div className="flex items-center gap-4 mb-4 text-xs font-black" style={{ color: '#000000' }}>
                  <span>COLOR REFERENCE:</span>
                  <div className="flex items-center gap-2">
                    <span className="w-16 h-4 inline-block" style={{ backgroundColor: '#dc2626', border: '1px solid #000000' }}></span> SOLD
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-16 h-4 inline-block" style={{ backgroundColor: '#00a2e8', border: '1px solid #000000' }}></span> RESERVED
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-16 h-4 inline-block" style={{ backgroundColor: '#ffffff', border: '1px solid #000000' }}></span> AVAILABLE
                  </div>
                </div>

                {/* Data Table */}
                <table className="w-full table-fixed text-center border-collapse text-[7px] font-black" style={{ color: '#000000' }}>
                <thead>
                  {bToRender === 'A' && (
                    <tr>
                      <th colSpan={2} className="px-0.5 py-0.5 whitespace-nowrap" style={{ border: '1px solid #000000', backgroundColor: '#e5e7eb' }}></th>
                      {["Studio", "Studio", "2Bedroom", "Studio", "Studio", "Studio", "1Bedroom", "Studio", "Studio", "1Bedroom", "1Bedroom", "1Bedroom", "Studio", "Studio", "2Bedroom", "Studio", "Studio", "1Bedroom", "1Bedroom", "1Bedroom", "Studio", "2Bedroom", "Studio", "Studio"].map((type, i) => (
                        <th key={`header-type-col-${i}`} className="px-0.5 py-0.5 text-[6px]" style={{ width: `${100 / (unitIndexes.length + 2)}%`, border: '1px solid #000000', backgroundColor: '#e5e7eb' }}>
                          {type}
                        </th>
                      ))}
                    </tr>
                  )}
                  <tr>
                    <th colSpan={2} className="px-0.5 py-0.5 whitespace-nowrap" style={{ border: '1px solid #000000', backgroundColor: '#e5e7eb' }}>Building {bToRender}</th>
                    {unitIndexes.map((idx, i) => (
                      <th key={`header-col-${i}`} className="px-0.5 py-0.5" style={{ width: `${100 / (unitIndexes.length + 2)}%`, border: '1px solid #000000', backgroundColor: '#e5e7eb' }}>
                        {i + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
            <tbody>
              {floors.map((floor, floorIndex) => {
                const floorRooms = buildingRooms.filter(r => String(r.Floor) === floor);
                
                return (
                  <React.Fragment key={`report-floor-${floorIndex}-${floor}`}>
                    {/* Row 1: Room Number */}
                    <tr>
                      <th rowSpan={4} className="text-lg w-12" style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}>{floor}</th>
                      <td className="w-12 font-black text-center" style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}></td>
                      {unitIndexes.map((idx, i) => {
                        const room = floorRooms.find(r => r.Room.endsWith(idx));
                        const isLobby = room && (room.Type?.toLowerCase().includes('lobby') || room.Type?.toLowerCase().includes('robby'));
                        
                        if (!room) return <td key={`r1-${floorIndex}-${i}`} style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}></td>;
                        if (isLobby) return <td key={`r1-${floorIndex}-${i}`} rowSpan={4} style={{ border: '1px solid #000000', backgroundColor: '#9ca3af' }}>LOBBY</td>;
                        
                        const isSold = room.Status === 'Booked';
                        const isReserved = room.Status !== 'Available' && !isSold;
                        const bgCol = isSold ? '#dc2626' : isReserved ? '#00a2e8' : '#ffffff';
                        const textCol = isSold || isReserved ? '#ffffff' : '#000000';

                        if (isSold) {
                          return (
                            <td 
                              key={`r1-${floorIndex}-${i}`} 
                              rowSpan={4}
                              className={`py-1 text-center h-full align-middle ${isAdmin ? 'cursor-pointer hover:opacity-80' : ''}`}
                              style={{ border: '1px solid #000000', backgroundColor: bgCol, color: textCol }}
                              onClick={() => isAdmin && onRoomSelect && onRoomSelect(room)}
                            >
                              <div className="flex flex-col items-center justify-center">
                                <span className="font-bold text-[8px] leading-tight">{room.Room} ({formatRoomType(room.Type)})</span>
                                <span className="font-black text-[10px] mt-0.5 tracking-widest">SOLD</span>
                              </div>
                            </td>
                          );
                        }

                        return (
                          <td 
                            key={`r1-${floorIndex}-${i}`} 
                            className={`py-1 text-center ${isAdmin ? 'cursor-pointer hover:opacity-80' : ''}`}
                            style={{ border: '1px solid #000000', backgroundColor: bgCol, color: textCol }}
                            onClick={() => isAdmin && onRoomSelect && onRoomSelect(room)}
                          >
                            <div className="flex flex-col">
                              <span>{room.Room}</span>
                              <span className="text-[5px] opacity-75 leading-none">{formatRoomType(room.Type)}</span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                    
                    {/* Row 2: SQM */}
                    <tr>
                      <td className="w-12 font-black text-center text-[7px]" style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}>SQM</td>
                      {unitIndexes.map((idx, i) => {
                        const room = floorRooms.find(r => r.Room.endsWith(idx));
                        const isLobby = room && (room.Type?.toLowerCase().includes('lobby') || room.Type?.toLowerCase().includes('robby'));
                        if (!room) return <td key={`r2-${floorIndex}-${i}`} style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}></td>;
                        if (isLobby) return null;

                        const isSold = room.Status === 'Booked';
                        if (isSold) return null;

                        const isReserved = room.Status !== 'Available' && !isSold;
                        const bgCol = isSold ? '#dc2626' : isReserved ? '#00a2e8' : '#ffffff';
                        const textCol = isSold || isReserved ? '#ffffff' : '#000000';

                        return (
                          <td 
                            key={`r2-${floorIndex}-${i}`} 
                            className={`py-1 ${isAdmin ? 'cursor-pointer hover:opacity-80' : ''}`} 
                            style={{ border: '1px solid #000000', backgroundColor: bgCol, color: textCol }}
                            onClick={() => isAdmin && onRoomSelect && onRoomSelect(room)}
                          >
                            {room.Size ? parseFloat(room.Size).toFixed(2) : '-'}
                          </td>
                        );
                      })}
                    </tr>
                    
                    {/* Row 3: Foreign Price */}
                    <tr>
                      <td className="w-12 font-black text-center text-[7px]" style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}>Foreign</td>
                      {unitIndexes.map((idx, i) => {
                        const room = floorRooms.find(r => r.Room.endsWith(idx));
                        const isLobby = room && (room.Type?.toLowerCase().includes('lobby') || room.Type?.toLowerCase().includes('robby'));
                        if (!room) return <td key={`r3-${floorIndex}-${i}`} style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}></td>;
                        if (isLobby) return null;
                        
                        const isSold = room.Status === 'Booked';
                        if (isSold) return null;

                        const isReserved = room.Status !== 'Available' && !isSold;
                        let text = formatDisplayPrice(room.PriceFQ || getRoomPrice(room));
                        if (isSold || isReserved) text = '';

                        const bgCol = isSold ? '#dc2626' : isReserved ? '#00a2e8' : '#ffffff';
                        const textCol = isSold || isReserved ? '#ffffff' : '#000000';

                        return (
                          <td 
                            key={`r3-${floorIndex}-${i}`} 
                            className={`py-0.5 text-[6px] text-center px-0.5 whitespace-nowrap ${isAdmin ? 'cursor-pointer hover:opacity-80' : ''}`} 
                            style={{ border: '1px solid #000000', backgroundColor: bgCol, color: textCol }}
                            onClick={() => isAdmin && onRoomSelect && onRoomSelect(room)}
                          >
                            {text.replace('฿', '')}
                          </td>
                        );
                      })}
                    </tr>
                    
                    {/* Row 4: Thai Price */}
                    <tr>
                      <td className="w-12 font-black text-center text-[7px]" style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}>Thai</td>
                      {unitIndexes.map((idx, i) => {
                        const room = floorRooms.find(r => r.Room.endsWith(idx));
                        const isLobby = room && (room.Type?.toLowerCase().includes('lobby') || room.Type?.toLowerCase().includes('robby'));
                        if (!room) return <td key={`r4-${floorIndex}-${i}`} style={{ border: '1px solid #000000', backgroundColor: '#ffffff' }}></td>;
                        if (isLobby) return null;
                        
                        const isSold = room.Status === 'Booked';
                        if (isSold) return null;

                        const isReserved = room.Status !== 'Available' && !isSold;
                        let text = formatDisplayPrice(room.PriceTC || getRoomPrice(room));
                        if (isSold || isReserved) text = '';
                        
                        const bgCol = isSold ? '#dc2626' : isReserved ? '#00a2e8' : '#ffffff';
                        const textCol = isSold || isReserved ? '#ffffff' : '#000000';
                        return (
                          <td 
                            key={`r4-${floorIndex}-${i}`} 
                            className={`py-0.5 text-[6px] text-center px-0.5 flex-wrap ${isAdmin ? 'cursor-pointer hover:opacity-80' : ''}`} 
                            style={{ border: '1px solid #000000', backgroundColor: bgCol, color: textCol }}
                            onClick={() => isAdmin && onRoomSelect && onRoomSelect(room)}
                          >
                            {text.replace('฿', '')}
                          </td>
                        );
                      })}
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>

          <div className="mt-4 text-center text-xs font-black" style={{ color: '#dc2626' }}>
            *** PRICE MAY CHANGE WITHOUT PRIOR NOTICE, CONTACT {isLoveitProject ? 'LOVE IT WONG AMAT BEACH' : 'SALES'} FOR UNIT AVAILABILITY BEFORE BOOKING ***
          </div>
          <div className="mt-2 text-center text-sm font-black uppercase" style={{ color: '#000000' }}>
            {isLoveitProject ? 'LOVE IT WONGAMAT BEACH PRICELIST AND MATRIX' : 'PROJECT PRICELIST AND MATRIX'}
          </div>
          
          {bToRender === 'A' && isLoveitProject && (
            <div className="mt-8 flex justify-center items-start gap-4 w-full h-[250px]">
              <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
              <img src={loveitMatrixPlan('A')} alt="Building A Plan" className="h-full object-contain" />
            </div>
          )}
          {bToRender === 'B' && isLoveitProject && (
            <div className="mt-8 flex justify-center items-start gap-4 w-full h-[250px]">
              <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
              <img src={loveitMatrixPlan('B')} alt="Building B Plan" className="h-full object-contain" />
            </div>
          )}
          {bToRender === 'C' && isLoveitProject && (
            <div className="mt-8 flex justify-center items-start gap-4 w-full h-[250px]">
              <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
              <img src={loveitMatrixPlan('C')} alt="Building C Plan" className="h-full object-contain" />
            </div>
          )}
          {bToRender === 'D' && isLoveitProject && (
            <div className="mt-8 flex justify-center items-start gap-4 w-full h-[250px]">
              <img src={`/loveall.jpg?v=${APP_CACHE_BUSTER}`} alt="Love It Master Plan" className="h-full object-contain" />
              <img src={loveitMatrixPlan('D')} alt="Building D Plan" className="h-full object-contain" />
            </div>
          )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
