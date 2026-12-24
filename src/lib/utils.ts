import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getMarinaPlanUrl } from '../marina';
import { loveitFloorPlan } from './loveitPlans';
import { getProjectPlanUrl, projectPlanSetOf } from './projectPlans';
import { getOlympusPlanUrl, isOlympusRoom, parseOlympusRoom } from '../olympus';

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

/**
 * โควตาที่ห้องนี้ถูกเลือกไว้แล้ว: 'TC' | 'TQ' | 'FQ' หรือ '' ถ้ายังไม่ได้เลือก
 * รับทั้งรหัส (TC/TQ/FQ) และชื่อเต็ม (Thai Company / Thai / Foreigner) — ค่าอื่นถือว่ายังไม่เลือก
 * ใช้ตัดสินว่าจะแสดงราคาเฉพาะโควตาที่เลือก หรือแสดงทุกโควตาให้เทียบกัน
 */
export function selectedQuotaCode(room: { Quota?: unknown } | null | undefined): 'TC' | 'TQ' | 'FQ' | '' {
  const q = String(room?.Quota ?? '').toUpperCase().trim();
  if (q === 'TC' || q === 'THAI COMPANY') return 'TC';
  if (q === 'TQ' || q === 'THAI QUOTA' || q === 'THAI') return 'TQ';
  if (q === 'FQ' || q === 'FOREIGN QUOTA' || q === 'FOREIGNER' || q === 'FOREIGN') return 'FQ';
  return '';
}

// นิยามอยู่ที่ lib/cacheBuster.ts — re-export ไว้ที่นี่เพราะทั้งโปรเจกต์ import จาก lib/utils กันหมดแล้ว
import { APP_CACHE_BUSTER } from './cacheBuster';
export { APP_CACHE_BUSTER };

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

  // Olympus: แปลนอาคาร (ภาพเดียวทุกชั้น) — เคยไม่คืนค่า ทำให้ใบเสนอราคาไม่มีผังชั้น
  if (isOlympusRoom(room)) {
    const url = getOlympusPlanUrl(parseOlympusRoom(room).building);
    return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
  }

  // ต้องมาก่อนเงื่อนไข LOVEIT ด้านล่าง เพราะมันถือว่า "ตึก A-D" ทุกโครงการเป็น LOVEIT (เช่น Pratumnak ตึก A/B)
  if (projectPlanSetOf(projName)) {
    const url = getProjectPlanUrl(projName, parseRoomCode(room).floor);
    return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
  }

  // "ตึก A-D" ใช้เดาว่าเป็น LOVEIT ได้เฉพาะห้องที่ไม่มีชื่อโครงการ — ห้องของโครงการอื่นที่ตั้งชื่อตึกเป็น A-D
  // (เช่น City Garden Pattaya) ต้องไม่ได้แผนผังของ LOVEIT (ตรงกับ getProjectType ที่ถือว่าเป็นโครงการอื่น)
  const hasOtherProjectName = !!projName && projName !== 'UNDEFINED' && projName !== 'NULL' && projName !== 'FALSE';
  if (projName.includes('LOVEIT') || projName.includes('LOVE IT') || (!hasOtherProjectName && ['A', 'B', 'C', 'D'].includes(b))) {
    // ชื่อไฟล์ทั้งหมดอยู่ที่ lib/loveitPlans.ts ที่เดียว
    return loveitFloorPlan(b, floorNum);
  }

  return undefined;
}

/** รหัสห้องสองค่านี้คือห้องเดียวกันไหม (ลิงก์ที่พิมพ์มาอาจเป็นตัวเล็กหรือมีช่องว่างติดมา) */
export const sameRoomCode = (a: unknown, b: unknown): boolean => {
  const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();
  const x = norm(a);
  return x !== '' && x === norm(b);
};

/**
 * ลิงก์ตรงไปห้อง — `https://booking.chaithanin.com/?project=loveit&room=A1203`
 *
 * ใส่โครงการมาด้วยเพราะรหัสห้องซ้ำกันข้ามโครงการได้ (ฐานข้อมูลบังคับไม่ซ้ำแค่ในโครงการเดียวกัน)
 * เช่น LOVEIT A323 กับ OLYMPUS A323 (ย่อมาจาก APOLLO323) เป็นห้องละห้อง
 */
export function roomShareUrl(projectId: string, roomCode: string, origin?: string): string {
  const base = origin ?? (typeof window === 'undefined' ? '' : window.location.origin);
  const q = new URLSearchParams({ project: projectId, room: String(roomCode ?? '').trim() });
  return `${base}/?${q.toString()}`;
}

/**
 * ตัวเลือกในฟิลเตอร์สถานะ → สถานะจริงในฐานข้อมูล
 *
 * ค่าในฐานข้อมูลมีแค่ห้าค่า (ROOM_STATUSES): Available · Reserved · Pending · Waiting Payment · Booked
 * "ขายแล้ว" ของฝั่งผู้ใช้คือ `Booked` — เดิมหน้าเว็บเทียบกับ "Sold"/"Sale" ที่ไม่มีอยู่จริง
 * ฟิลเตอร์จึงคืนศูนย์ห้องมาตลอด ทั้งที่มีห้องขายแล้วเป็นพันห้อง
 *
 * ทุกค่าในตารางนี้ถูกเทสว่าต้องเป็นสมาชิกของ ROOM_STATUSES จริง (src/lib/utils.test.ts)
 */
export const STATUS_FILTERS: Record<string, string[]> = {
  Available: ['Available'],
  Reserved: ['Reserved'],
  // "รอยืนยัน" รวมทุกสถานะที่ยังไม่จบ ไม่ใช่แค่ Pending (พฤติกรรมเดิมของหน้าเว็บ)
  Pending: ['Pending', 'Reserved', 'Waiting Payment'],
  Sold: ['Booked'],
};

/** ข้อความที่แสดงแทนราคาที่ไม่ควรโชว์ (เช่น ห้องที่ขายแล้ว) */
export const PRICE_NOT_AVAILABLE = 'N/A';

/**
 * ห้องที่ขายแล้ว = สถานะ `Booked` (ที่หน้าเว็บเรียกว่า "Sold") — เหมือนที่ MatrixReport ใช้ตัดสิน
 * ห้องแบบนี้ไม่แสดงราคา TC / TQ / FQ แต่แสดง N/A แทน (ราคายังอยู่ในฐานข้อมูล แอดมินแก้ได้ที่ Room Manager)
 */
export function isSoldRoom(room: { Status?: unknown } | null | undefined): boolean {
  return room?.Status === 'Booked';
}

/**
 * แสดงราคาได้เฉพาะห้องที่ว่าง (Available) เท่านั้น — จอง/รอชำระ/ขายแล้ว ซ่อนราคาทุกที่ แล้วแสดงสถานะแทน
 * เป็นแค่การแสดงผล: ราคาในฐานข้อมูลและประวัติใบเสนอราคาไม่ถูกแตะ และกลับมาแสดงเองเมื่อห้องกลับเป็น Available
 * ห้องที่ไม่มีสถานะ (ข้อมูลไม่ครบ) ถือว่าซ่อนไว้ก่อน ดีกว่าเผลอโชว์ราคาของห้องที่ไม่ว่าง
 */
export function isPriceVisible(room: { Status?: unknown } | null | undefined): boolean {
  return String(room?.Status ?? '').trim() === 'Available';
}

/** ข้อความสถานะที่แสดงแทนราคา — Booked เรียกว่า Sold ตามที่หน้าเว็บใช้ */
export function statusInsteadOfPrice(room: { Status?: unknown } | null | undefined): string {
  const st = String(room?.Status ?? '').trim();
  return st === 'Booked' ? 'Sold' : st || PRICE_NOT_AVAILABLE;
}

/** ราคาที่จัดรูปแล้ว หรือสถานะแทนราคาเมื่อห้องไม่ว่าง */
export function priceOrStatus(room: { Status?: unknown } | null | undefined, formatted: string): string {
  return isPriceVisible(room) ? formatted : statusInsteadOfPrice(room);
}

/** ห้องนี้ตรงกับตัวเลือกฟิลเตอร์สถานะไหม — 'All' หรือค่าที่ไม่รู้จักถือว่าผ่านหมด ไม่กรองทิ้งเงียบๆ */
export function matchesStatusFilter(status: unknown, filter: string): boolean {
  if (!filter || filter === 'All') return true;
  const allowed = STATUS_FILTERS[filter];
  if (!allowed) return true;
  return allowed.includes(String(status ?? '').trim());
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
  /**
   * ห้องรวมใช้ **รหัสแรก** เป็นตัวแทน เช่น "2024-2025" → 2024 (ชั้น 20 ยูนิต 24)
   * ถ้าอ่านตัวเลขทั้งก้อนติดกันจะได้ "20242025" แล้วชั้นกลายเป็น 202420
   * ซึ่งทำให้ห้องรวมหลุดออกจากช่วงชั้นและไปอยู่ท้ายสุดเวลาเรียงลำดับ
   * (ตรงกับที่ Building Matrix วางช่องไว้ — marinaMatrix.ts ใช้รหัสแรกเหมือนกัน)
   */
  const firstSegment = code.split(/\s*[-\/]\s*/)[0];
  const digits = (firstSegment.replace(/[^0-9]/g, "") || code.replace(/[^0-9]/g, ""));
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
