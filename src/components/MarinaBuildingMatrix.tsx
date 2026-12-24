import React, { useMemo } from 'react';
import { Room } from '../types';
import { cn } from '../lib/utils';
import { useT } from '../i18n';
import { MARINA_LEFT_UNITS, MARINA_RIGHT_UNITS, MatrixCell, MatrixRow, buildMarinaMatrix, summarizeMatrix } from '../lib/marinaMatrix';

/**
 * Building Matrix ของ MARINA GOLDEN BAY – VICTORIA (หน้า ALL): ตารางรูปทรงอาคารตามผัง "Pricelist and Matrix"
 *   ซ้าย = JOMTIEN VIEW (ห้อง 15-28) | แกนลิฟต์ | ขวา = PATTAYA VIEW (ห้อง 01-14); ชั้น 50 บนสุด → ที่จอดรถชั้น 1 ล่างสุด
 *   ช่องห้อง: เลขห้อง / ขนาด / ราคา (ว่าง) หรือสถานะ — สีตามผัง: ขาว = ว่าง, ฟ้า = จอง, แดง = ขายแล้ว (+ เหลือง = HOLDING, ส้ม = BOOKED ของระบบ)
 */
interface Props {
  rooms: Room[];
  selectedRooms?: Room[];
  onRoomClick?: (room: Room) => void;
  monthLabel?: string;
}

const STATUS_STYLE: Record<string, string> = {
  AVAILABLE: 'bg-white text-slate-900 border-slate-300',
  HOLDING: 'bg-amber-300 text-slate-900 border-amber-400',
  RESERVED: 'bg-sky-400 text-white border-sky-500',
  BOOKED: 'bg-orange-400 text-white border-orange-500',
  SOLD: 'bg-red-600 text-white border-red-700',
  // ห้องที่ถูกกลืนไปกับห้องรวมแล้ว หรือถูกปิดด้วยเหตุอื่น — ไม่ใช่ยูนิตที่ขายอยู่
  INACTIVE: 'bg-slate-200 text-slate-500 border-slate-300',
};

const LEGEND: { key: string; label: string; cls: string }[] = [
  { key: 'AVAILABLE', label: 'AVAILABLE', cls: STATUS_STYLE.AVAILABLE },
  { key: 'HOLDING', label: 'HOLDING', cls: STATUS_STYLE.HOLDING },
  { key: 'RESERVED', label: 'RESERVED', cls: STATUS_STYLE.RESERVED },
  { key: 'BOOKED', label: 'BOOKED', cls: STATUS_STYLE.BOOKED },
  { key: 'SOLD', label: 'SOLD', cls: STATUS_STYLE.SOLD },
  { key: 'INACTIVE', label: 'INACTIVE', cls: STATUS_STYLE.INACTIVE },
];

/**
 * รหัสห้องรวมยาวกว่าช่องที่มี ("4501-4502-4503" ยาว 14 ตัวใน 3 ช่อง = 138px)
 * ย่อขนาดตัวอักษรตามจำนวนตัวอักษรต่อช่อง เพื่อไม่ให้ตัวหนังสือล้นออกนอกกรอบ
 * (ช่องกว้าง 46px ต่อหนึ่ง span — ประมาณ 8 ตัวอักษรที่ 10px, 11 ตัวที่ 8px)
 */
const codeSizeCls = (code: string, span: number): string => {
  const perCell = code.length / Math.max(1, span);
  if (perCell <= 8) return 'text-[10px]';
  if (perCell <= 11) return 'text-[8px]';
  return 'text-[7px]';
};

const fmtPrice = (n: number) => (n > 0 ? Math.round(n).toLocaleString('en-US') : '');
const fmtSize = (n: number) => (n > 0 ? n.toFixed(2) : '');

const CELL_W = 'w-[46px] min-w-[46px]';
const CORE_W = 'w-[64px] min-w-[64px]';

const UnitCell: React.FC<{ cell: Extract<MatrixCell, { kind: 'unit' }>; selected: boolean; onClick?: () => void }> = ({ cell, selected, onClick }) => (
  <td colSpan={cell.span} className="p-0 align-top">
    <button
      type="button"
      onClick={onClick}
      title={`${cell.code} · ${fmtSize(cell.size)} sq.m · ${cell.status}${cell.status === 'AVAILABLE' && cell.price ? ` · ${fmtPrice(cell.price)}` : ''}`}
      className={cn(
        'w-full h-[46px] border text-center leading-tight flex flex-col items-center justify-center px-0.5 transition-all',
        STATUS_STYLE[cell.status] || STATUS_STYLE.AVAILABLE,
        'hover:brightness-95 hover:z-10 hover:shadow-md',
        selected && 'ring-2 ring-[#c9a84c] ring-inset shadow-[0_0_0_2px_#fff_inset]',
      )}
    >
      <span className={cn('font-black tracking-tight whitespace-nowrap', codeSizeCls(cell.code, cell.span))}>{cell.code}</span>
      <span className="text-[8px] font-semibold opacity-90">{fmtSize(cell.size)}</span>
      <span className="text-[8px] font-bold whitespace-nowrap">{cell.status === 'AVAILABLE' ? fmtPrice(cell.price) : cell.status}</span>
    </button>
  </td>
);

const renderCells = (cells: MatrixCell[], units: number[], side: 'left' | 'right', selectedKeys: Set<string>, onRoomClick?: (room: Room) => void) =>
  cells.map((cell, i) => {
    const key = `${side}-${units[i]}`;
    if (cell.kind === 'covered') return null;
    if (cell.kind === 'unit') {
      const selected = cell.rooms.some((r) => selectedKeys.has(String(r.Room)));
      return <UnitCell key={key} cell={cell} selected={selected} onClick={onRoomClick ? () => onRoomClick(cell.rooms[0]) : undefined} />;
    }
    if (cell.kind === 'garden') {
      return (
        <td key={key} className={cn(CELL_W, 'h-[46px] border border-slate-200 bg-emerald-50 text-[7px] font-black text-emerald-700 text-center align-middle tracking-widest')}>GARDEN</td>
      );
    }
    return <td key={key} className={cn(CELL_W, 'h-[46px] border-b border-dotted border-slate-100')} />;
  });

const SpecialRow: React.FC<{ row: MatrixRow; text: string }> = ({ row, text }) => (
  <tr>
    <td className="sticky left-0 z-10 bg-white text-[10px] font-black text-slate-700 text-center border border-slate-300 px-1">{row.label}</td>
    <td colSpan={14} className="h-[30px] border border-slate-300 bg-slate-100 text-[9px] font-black uppercase tracking-widest text-slate-700 text-center">{text}</td>
    <td className={cn(CORE_W, 'border border-slate-300 bg-slate-200 text-[8px] font-black text-slate-600 text-center')}>{row.core}</td>
    <td colSpan={14} className="h-[30px] border border-slate-300 bg-slate-100 text-[9px] font-black uppercase tracking-widest text-slate-700 text-center">{text}</td>
  </tr>
);

export const MarinaBuildingMatrix: React.FC<Props> = ({ rooms, selectedRooms = [], onRoomClick, monthLabel }) => {
  const { t } = useT();
  const rows = useMemo(() => buildMarinaMatrix(rooms), [rooms]);
  const summary = useMemo(() => summarizeMatrix(rooms), [rooms]);
  const selectedKeys = useMemo(() => new Set(selectedRooms.map((r) => String(r.Room))), [selectedRooms]);
  const month = monthLabel || new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();

  return (
    <div className="marina-building-matrix bg-white rounded-2xl border border-slate-200 shadow-sm p-3 sm:p-5">
      {/* หัวเรื่อง */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <img src="/MGB.png" alt="Marina Golden Bay" className="h-12 w-auto object-contain" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          <div>
            <h2 className="text-base sm:text-lg font-display font-black uppercase tracking-tight text-slate-900">MARINA GOLDEN BAY - VICTORIA BUILDING</h2>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">PRICELIST AND MATRIX - MONTH OF {month}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 mr-1">{t('Legend')}:</span>
          {LEGEND.map((l) => (
            <span key={l.key} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600">
              <span className={cn('inline-block w-4 h-4 rounded border', l.cls)} />
              {l.label} <span className="text-slate-400 font-medium">({summary[l.key as keyof typeof summary]})</span>
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-slate-900" style={{ minWidth: 14 * 46 * 2 + 64 + 44 }}>
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white text-[8px] font-black uppercase text-slate-400 text-left px-1 align-bottom">Floor</th>
              <th colSpan={14} className="h-7 bg-yellow-300 text-[11px] font-black uppercase tracking-[0.2em] text-slate-900 border border-yellow-400">JOMTIEN VIEW</th>
              <th className={cn(CORE_W, 'text-[7px] font-black uppercase text-slate-500 align-bottom')}>ELEVATOR</th>
              <th colSpan={14} className="h-7 bg-yellow-300 text-[11px] font-black uppercase tracking-[0.2em] text-slate-900 border border-yellow-400">PATTAYA VIEW</th>
            </tr>
            <tr>
              <th className="sticky left-0 z-10 bg-white" />
              {MARINA_LEFT_UNITS.map((u) => <th key={`hl-${u}`} className={cn(CELL_W, 'text-[8px] font-bold text-slate-400 pb-0.5')}>{String(u).padStart(2, '0')}</th>)}
              <th className="bg-slate-100 text-[7px] font-black text-slate-500 border-x border-slate-200">LOBBY</th>
              {MARINA_RIGHT_UNITS.map((u) => <th key={`hr-${u}`} className={cn(CELL_W, 'text-[8px] font-bold text-slate-400 pb-0.5')}>{String(u).padStart(2, '0')}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              if (row.kind === 'pool') return <SpecialRow key={row.key} row={row} text="SWIMMING POOL" />;
              if (row.kind === 'facilities') return <SpecialRow key={row.key} row={row} text="LOBBY & FACILITIES ( GYM, SAUNA, STEAM, RESTAURANT, COFFEE SHOP )" />;
              if (row.kind === 'parking') return <SpecialRow key={row.key} row={row} text="CAR PARKING" />;
              return (
                <tr key={row.key}>
                  <td className="sticky left-0 z-10 bg-white text-[10px] font-black text-slate-700 text-center border border-slate-300 px-1">{row.label}</td>
                  {renderCells(row.left, MARINA_LEFT_UNITS, 'left', selectedKeys, onRoomClick)}
                  <td className={cn(CORE_W, 'border-x border-slate-300 bg-slate-100 text-[7px] font-black text-slate-500 text-center align-middle tracking-wider')}>{row.core || (row.floors[0] % 2 === 0 ? 'LOBBY' : 'ELEVATOR')}</td>
                  {renderCells(row.right, MARINA_RIGHT_UNITS, 'right', selectedKeys, onRoomClick)}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 bg-white" />
              <td colSpan={14} className="h-7 bg-yellow-300 text-[10px] font-black uppercase tracking-widest text-slate-900 text-center border border-yellow-400">LEFT SIDE FROM THE ELEVATOR</td>
              <td />
              <td colSpan={14} className="h-7 bg-yellow-300 text-[10px] font-black uppercase tracking-widest text-slate-900 text-center border border-yellow-400">RIGHT SIDE FROM THE ELEVATOR</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-[10px] font-bold text-red-600">*** PRICE(S) MAY CHANGE WITHOUT PRIOR NOTICE, CONTACT MARINA GOLDEN BAY VICTORIA FOR UNIT AVAILABILITY BEFORE BOOKING</p>
    </div>
  );
};
