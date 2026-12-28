/**
 * ตัวกรองห้อง: ราคา (ช่วงที่พิมพ์เอง) · ชนิดห้อง (เลือกได้หลายแบบ) · โควตา · ขนาด (ตร.ม.)
 * และตัวอ่านคำค้นแบบฉลาด — พิมพ์ "2 bed under 4m foreign" ในช่องค้นหาแล้วระบบแยกเป็นตัวกรองให้เอง
 *
 * ทำไมแยกเป็นไฟล์: เดิมตัวกรองราคา/ชนิด/โควตาอยู่ในแถบที่ซ่อนบนมือถือ และเมื่อพิมพ์ค้นหาตัวกรองทั้งหมดถูกข้าม
 * ที่นี่เป็นฟังก์ชันล้วน (ไม่แตะ React) เพื่อให้เทสได้ และให้ทั้งหน้ามือถือกับเดสก์ท็อปใช้ตรรกะเดียวกัน
 */
import { getRoomPrice, isPriceVisible } from './utils';
import { bedroomsOf, type SearchableRoom } from './roomSearch';
import { roomArea } from './quota';

export type QuotaGroup = 'All' | 'Thai' | 'Foreign';

export interface RoomFilters {
  /** ราคา (บาท) รวมค่าขอบ — ไม่ใส่ = ไม่จำกัด */
  priceMin?: number;
  priceMax?: number;
  /** จำนวนห้องนอนที่เลือก: 0 = สตูดิโอ, 1, 2, 3 = สามห้องนอนขึ้นไป — ว่าง = ทุกแบบ */
  beds: number[];
  quota: QuotaGroup;
  /** พื้นที่ (ตร.ม.) รวมค่าขอบ */
  areaMin?: number;
  areaMax?: number;
}

export const EMPTY_FILTERS: RoomFilters = { beds: [], quota: 'All' };

/** ช่วงราคาให้กดเลือกเร็ว ๆ (หน่วยบาท) */
export const PRICE_PRESETS: { key: string; min?: number; max?: number }[] = [
  { key: 'upto2.5', max: 2_500_000 },
  { key: '2.5-3', min: 2_500_000, max: 3_000_000 },
  { key: '3-4', min: 3_000_000, max: 4_000_000 },
  { key: '4-5', min: 4_000_000, max: 5_000_000 },
  { key: 'over5', min: 5_000_000 },
];

/** ชนิดห้องที่เลือกได้ (ค่าตรงกับ RoomFilters.beds) */
export const BED_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Studio' },
  { value: 1, label: '1 Bed' },
  { value: 2, label: '2 Bed' },
  { value: 3, label: '3+ Bed' },
];

export interface FilterableRoom extends SearchableRoom {
  Status?: unknown;
  Quota?: unknown;
  SizeValue?: number;
  Size?: string;
}

const isThaiQuota = (q: string) => q.includes('thai') || q.includes('tc') || q.includes('tq');
const isForeignQuota = (q: string) => q.includes('foreign') || q.includes('fq');

export function matchesQuotaGroup(room: FilterableRoom, group: QuotaGroup): boolean {
  if (group === 'All') return true;
  const q = String(room.Quota ?? '').toLowerCase();
  return group === 'Foreign' ? isForeignQuota(q) : isThaiQuota(q);
}

/** ห้องนี้ผ่านตัวกรองชนิดห้องไหม — ห้องที่ไม่รู้จำนวนห้องนอนไม่ผ่าน (ไม่เดาให้) */
export function matchesBeds(room: FilterableRoom, beds: number[]): boolean {
  if (beds.length === 0) return true;
  const n = bedroomsOf(room);
  if (n === null) return false;
  return beds.some((b) => (b >= 3 ? n >= 3 : n === b));
}

export function isEmptyFilters(f: RoomFilters): boolean {
  return f.priceMin === undefined && f.priceMax === undefined && f.beds.length === 0 && f.quota === 'All' && f.areaMin === undefined && f.areaMax === undefined;
}

/** จำนวนกลุ่มตัวกรองที่เปิดอยู่ (ราคา/ชนิด/โควตา/ขนาด นับกลุ่มละ 1) — ใช้เป็นเลขบนปุ่ม Filters */
export function countActiveFilters(f: RoomFilters): number {
  let n = 0;
  if (f.priceMin !== undefined || f.priceMax !== undefined) n++;
  if (f.beds.length) n++;
  if (f.quota !== 'All') n++;
  if (f.areaMin !== undefined || f.areaMax !== undefined) n++;
  return n;
}

export function applyRoomFilters<T extends FilterableRoom>(rooms: T[], f: RoomFilters): T[] {
  if (isEmptyFilters(f)) return rooms;
  const priced = f.priceMin !== undefined || f.priceMax !== undefined;
  const sized = f.areaMin !== undefined || f.areaMax !== undefined;
  return rooms.filter((r) => {
    if (!matchesBeds(r, f.beds)) return false;
    if (!matchesQuotaGroup(r, f.quota)) return false;
    if (priced) {
      // ห้องที่ไม่ว่างไม่มีราคาให้เทียบ (ซ่อนไว้) — ไม่ให้ไปติดกลุ่ม "ไม่เกิน 2.5M" เพราะราคาเป็น 0
      if (!isPriceVisible(r)) return false;
      const p = getRoomPrice(r);
      if (f.priceMin !== undefined && p < f.priceMin) return false;
      if (f.priceMax !== undefined && p > f.priceMax) return false;
    }
    if (sized) {
      const a = roomArea(r);
      if (!(a > 0)) return false; // ไม่รู้ขนาด = ไม่เดาให้
      if (f.areaMin !== undefined && a < f.areaMin) return false;
      if (f.areaMax !== undefined && a > f.areaMax) return false;
    }
    return true;
  });
}

/** รวมตัวกรองสองชุด (ตัดกัน): ช่วงราคา/ขนาดแคบลง, โควตาที่ระบุทับ "All" */
export function mergeFilters(a: RoomFilters, b: Partial<RoomFilters>): RoomFilters {
  const lo = (x?: number, y?: number) => (x === undefined ? y : y === undefined ? x : Math.max(x, y));
  const hi = (x?: number, y?: number) => (x === undefined ? y : y === undefined ? x : Math.min(x, y));
  return {
    priceMin: lo(a.priceMin, b.priceMin),
    priceMax: hi(a.priceMax, b.priceMax),
    beds: b.beds && b.beds.length ? (a.beds.length ? a.beds.filter((x) => b.beds!.includes(x)) : b.beds) : a.beds,
    quota: b.quota && b.quota !== 'All' ? b.quota : a.quota,
    areaMin: lo(a.areaMin, b.areaMin),
    areaMax: hi(a.areaMax, b.areaMax),
  };
}

/* ───────────────────────── คำค้นแบบฉลาด ───────────────────────── */

export interface SmartQuery {
  /** ข้อความที่เหลือหลังแยกตัวกรองออก — ส่งต่อให้ตัวค้นหารหัสห้อง/ชื่อโครงการ */
  text: string;
  filters: Partial<RoomFilters>;
  /** คำที่ระบบเข้าใจและแปลงเป็นตัวกรอง (ไว้แสดงให้ผู้ใช้เห็น) */
  understood: { kind: 'price' | 'quota'; label: string }[];
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const UNIT = String.raw`(?:m|mb|mil|million|ล้านบาท|ล้าน)`;
const toBaht = (n: string) => Math.round(parseFloat(n) * 1_000_000);

/** 2_500_000 → "2.5M" */
export const millionsLabel = (n: number) => `${Number((n / 1_000_000).toFixed(2))}M`;

/**
 * อ่านราคาและโควตาจากคำค้น แล้วคืนข้อความที่เหลือ
 *   "2 bed under 4m"        → text "2 bed", ราคาไม่เกิน 4M
 *   "paradise 3-5m foreign" → text "paradise", ราคา 3M–5M, โควตาต่างชาติ
 *   "ไม่เกิน 3 ล้าน"           → ราคาไม่เกิน 3M
 * ตัวเลขต้องมีหน่วย (m / ล้าน) ถึงจะถือเป็นราคา — "2 bed" และรหัสห้อง "819" จึงไม่ถูกเข้าใจผิด
 */
export function parseSmartQuery(raw: string): SmartQuery {
  let s = ` ${String(raw ?? '').toLowerCase()} `;
  const filters: Partial<RoomFilters> = {};
  const understood: SmartQuery['understood'] = [];
  const take = (re: RegExp, on: (m: RegExpExecArray) => void) => {
    const m = re.exec(s);
    if (!m) return false;
    on(m);
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    return true;
  };

  // ช่วง: 3-5m · 3m-5m · 3 to 5 million · 3-5 ล้าน
  take(new RegExp(String.raw`\s${NUM}\s*${UNIT}?\s*(?:-|–|—|to|ถึง)\s*${NUM}\s*${UNIT}(?=\s|$)`, 'u'), (m) => {
    const a = toBaht(m[1]);
    const b = toBaht(m[2]);
    filters.priceMin = Math.min(a, b);
    filters.priceMax = Math.max(a, b);
    understood.push({ kind: 'price', label: `${millionsLabel(filters.priceMin)} – ${millionsLabel(filters.priceMax)}` });
  });
  if (filters.priceMin === undefined) {
    take(new RegExp(String.raw`\s(?:under|below|max|up\s*to|<=?|≤|ไม่เกิน|ต่ำกว่า|น้อยกว่า)\s*${NUM}\s*${UNIT}(?=\s|$)`, 'u'), (m) => {
      filters.priceMax = toBaht(m[1]);
      understood.push({ kind: 'price', label: `≤ ${millionsLabel(filters.priceMax)}` });
    });
    take(new RegExp(String.raw`\s(?:over|above|min|from|>=?|≥|ตั้งแต่|มากกว่า|เกิน)\s*${NUM}\s*${UNIT}(?=\s|$)`, 'u'), (m) => {
      filters.priceMin = toBaht(m[1]);
      understood.push({ kind: 'price', label: `≥ ${millionsLabel(filters.priceMin)}` });
    });
  }

  if (take(/\s(?:foreign|fq|ต่างชาติ)(?=\s|$)/u, () => {})) {
    filters.quota = 'Foreign';
    understood.push({ kind: 'quota', label: 'Foreign' });
  } else if (take(/\s(?:thai|tc|tq|คนไทย)(?=\s|$)/u, () => {})) {
    filters.quota = 'Thai';
    understood.push({ kind: 'quota', label: 'Thai' });
  }

  return { text: s.replace(/\s+/g, ' ').trim(), filters, understood };
}
