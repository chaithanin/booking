import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getMarinaPlanUrl } from '../marina';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('th-TH', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRoomType(type: string | undefined): string {
  const t = String(type || '1BED').trim();
  const lower = t.toLowerCase();
  if (lower === '1bed' || lower === '1 bed') return '1Bedroom';
  if (lower === '2beds' || lower === '2 beds' || lower === '2bed') return '2Bedroom';
  return t;
}

export function formatCompactCurrency(value: number) {
  return (value / 1000000).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + ' M';
}

export function formatDisplayPrice(value: number | string | undefined | null) {
  const numValue = Number(value);
  if (!numValue || isNaN(numValue) || numValue === 0) {
    return "-";
  }
  return formatCurrency(numValue);
}

export function getRoomPrice(room: any) {
  if (!room) return 0;
  
  const projName = String(room.Project || '').toUpperCase().trim();
  const isCGProject = [
      'CITY GARDEN PATTAYA',
      'CITY GARDEN PRATUMNAK',
      'CITY GARDEN TOWER',
      'CITY GARDEN TROPICANA',
      'OLYMPUS CITY GARDEN',
      'OLYMPUS CITY GARDEN -',
      'PARADISE OCEAN VIEW',
      'THE CLOUD PATTAYA'
  ].includes(projName);

  let price: any = 0;
  
  if (isCGProject) {
    if (room.Quota === 'FQ') price = room.PriceFQ || 0;
    else if (room.Quota === 'TQ') price = room.PriceTQ || 0;
    else if (room.Quota === 'TC') price = room.PriceTC || 0;
    else price = room.Price || 0;
  } else {
    if (room.Quota === 'FQ') price = room.PriceFQ || room.Price || 0;
    else if (room.Quota === 'TQ') price = room.PriceTQ || room.Price || 0;
    else if (room.Quota === 'TC') price = room.PriceTC || room.Price || 0;
    else price = room.PriceTC || room.Price || 0;
  }
  
  if (typeof price === 'string') {
    const parsed = Number(price.replace(/[^0-9.-]+/g, ""));
    return isNaN(parsed) ? 0 : parsed;
  }
  return price || 0;
}

export const APP_CACHE_BUSTER = new Date().getTime();

export function getFloorPlanUrl(room: any) {
  if (!room) return undefined;
  
  const projName = String(room.Project || '').toUpperCase().trim();
  const b = String(room.Building).toUpperCase();
  const floorNum = parseInt(String(room.Floor));

  if (projName.includes('LUMINA')) {
    return `/LUMINA/Lumina.jpg?v=${APP_CACHE_BUSTER}`;
  }

  if (projName.includes('MARINA')) {
    const url = getMarinaPlanUrl(parseRoomCode(room).floor, [String(room.Room || '').replace(/[^0-9]/g, '').slice(-2).padStart(2, '0')]);
    return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
  }

  if (projName.includes('LOVEIT') || projName.includes('LOVE IT') || ['A', 'B', 'C', 'D'].includes(b)) {
    if (b === "B") {
      if (floorNum === 1) return `/BP1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/BP2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/BP38.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "C") {
      return `/CP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "D") {
      return `/DP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "A") {
      if (floorNum === 1) return `/PA1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/PA2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/PA38.jpg?v=${APP_CACHE_BUSTER}`;
    }
  }
  
  return undefined;
}

/** ค่าจองมาตรฐาน และค่าจองของห้องใหญ่ (LUMINA / สองห้องนอน) */
export const BOOKING_FEE_STANDARD = 100000;
export const BOOKING_FEE_LARGE = 200000;

/**
 * ห้องนี้เป็นห้องสองห้องนอนไหม — ชื่อประเภทสะกดต่างกันในแต่ละโครงการ
 * (2 Bedroom · 2 Bedroom Corner · 2BR-A · 2Bed · Two Bedrooms · 2 ห้องนอน · 2 ห้องนอน combine)
 * ใช้เกณฑ์เดียวกับที่ getOlympusRoomTypeImage() ใช้เลือกรูปแปลน เพื่อให้สองที่ตัดสินเหมือนกัน
 */
export function isTwoBedroom(type: unknown): boolean {
  const t = String(type ?? '').toUpperCase().replace(/\s+/g, '');
  if (!t) return false;
  return /2BED|2BR|TWOBED|2ห้องนอน|^2(B|BD|RM)/.test(t);
}

export function getBookingFee(room: any) {
  if (!room) return 0;
  const projName = String(room.Project || '').toUpperCase().trim();
  const b = String(room.Building || '').toUpperCase().trim();
  const isLumina = projName.includes('LUMINA') || b.includes('LUMINA') || b === 'HOUSE';
  if (isLumina) return BOOKING_FEE_LARGE;
  // ห้องสองห้องนอนเก็บค่าจอง 200,000 ตามที่ผู้ดูแลระบบกำหนด (ทุกโครงการ)
  if (isTwoBedroom(room.Type)) return BOOKING_FEE_LARGE;
  return BOOKING_FEE_STANDARD;
}

export function getStatusColor(status: string, room?: any) {
  const type = String(room?.Type || '').toLowerCase().trim();
  if (type === 'robby' || type === 'lobby') {
    return 'bg-slate-400';
  }
  switch (status) {
    case 'Available':
      return 'bg-emerald-500';
    case 'Reserved':
      return 'bg-orange-500';
    case 'Pending':
      return 'bg-amber-500';
    case 'Waiting Payment':
      return 'bg-yellow-500';
    case 'Booked':
      return 'bg-rose-500';
    default:
      return 'bg-slate-400';
  }
}

/**
 * ถอดชั้น/เลขห้องจากรหัสห้อง เช่น "927" → ชั้น 9 ห้อง 27, "1004" → ชั้น 10 ห้อง 04, "A1205" → ชั้น 12 ห้อง 05
 * ใช้คอลัมน์ Floor ก่อนถ้ามี ไม่มีจึงถอดจากเลขห้อง (สองหลักท้ายคือเลขห้อง ที่เหลือคือชั้น)
 */
export function parseRoomCode(room: any): { prefix: string; floor: number; unit: number } {
  const code = String(room?.Room ?? "").toUpperCase().trim();
  const prefix = code.replace(/[0-9].*$/, "");
  const digits = code.replace(/[^0-9]/g, "");
  const floorCol = parseInt(String(room?.Floor ?? "").replace(/[^0-9]/g, ""), 10);
  let floor = isNaN(floorCol) ? NaN : floorCol;
  let unit = NaN;
  if (digits.length >= 3) {
    if (isNaN(floor)) floor = parseInt(digits.slice(0, -2), 10);
    unit = parseInt(digits.slice(-2), 10);
  } else if (digits.length > 0) {
    if (isNaN(floor)) floor = 0;
    unit = parseInt(digits, 10);
  }
  return { prefix, floor: isNaN(floor) ? 0 : floor, unit: isNaN(unit) ? 0 : unit };
}

/** เรียงห้องตามตึก/คำนำหน้า → ชั้น → เลขห้อง (927 มาก่อน 1004) */
export function compareRoomCodes(a: any, b: any): number {
  const ra = parseRoomCode(a);
  const rb = parseRoomCode(b);
  if (ra.prefix !== rb.prefix) return ra.prefix.localeCompare(rb.prefix);
  if (ra.floor !== rb.floor) return ra.floor - rb.floor;
  if (ra.unit !== rb.unit) return ra.unit - rb.unit;
  return String(a?.Room ?? "").localeCompare(String(b?.Room ?? ""), undefined, { numeric: true });
}
