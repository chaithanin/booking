import type { Room } from '../../types';
import { loveitBuilding, type LoveitBuilding } from '../loveitPlans';
import plansFile from './plans.json';
import { REPORT_PROJECTS, type ReportProject } from './projects';

/**
 * รายงานราคารายชั้นของ LOVEIT (Price Comparison by Floor)
 *
 * ทุกครั้งที่เปิดรายงาน ข้อมูลมาจากห้องในระบบ ณ ตอนนั้น ไม่มีไฟล์ราคาแยก
 * ห้องที่ไม่ใช่ Available (Pending / Waiting Payment / Reserved / Booked) แสดงเป็น SOLD ไม่แสดงราคา
 * ห้องที่เป็นล็อบบี้ (แบบห้อง Lobby หรือขนาด 0) รวมเป็นแถวเดียว เช่น "104–109 Lobby"
 *
 * แผนผังและตำแหน่งป้ายราคาอยู่ใน plans.json (ทำจากผังชั้นที่ฝ่ายขายใช้ — ลบป้ายชื่อห้องเดิมแล้ว)
 * ป้ายวาดทับลงบนรูปตอนเปิดรายงาน ดู render.ts
 */

export interface PlanTag {
  /** กรอบป้ายในหน่วยของผัง [x0, y0, x1, y1] */
  b: [number, number, number, number];
  /** ความกว้างช่องเลขห้องของป้ายแนวนอน (ค่าเริ่มต้น 99) */
  m?: number;
  /** ขนาดตัวอักษรของแถบประเภทห้องในป้ายแนวนอน (ค่าเริ่มต้น 13) */
  tf?: number;
}

export interface PlanGroup {
  building: LoveitBuilding;
  floors: number[];
  image: string;
  /** ตัวคูณจากหน่วยผังเป็นพิกเซลของรูปต้นฉบับ */
  S: number;
  /** ส่วนของรูปต้นฉบับที่ตัดมา [x0, y0, x1, y1] พิกเซล */
  crop: [number, number, number, number];
  width: number;
  height: number;
  /** เลขท้ายห้อง ("01") → ป้าย */
  tags: Record<string, PlanTag>;
  /** เลขท้ายห้อง → สีของห้องบนผัง (hex ไม่มี #) */
  colors: Record<string, string>;
}

const PLAN_GROUPS: PlanGroup[] = Object.values((plansFile as unknown as { groups: Record<string, PlanGroup> }).groups);

/** ผังของตึกและชั้นนี้ — null เมื่อไม่มีผัง */
export function planGroupFor(building: LoveitBuilding, floor: number): PlanGroup | null {
  return PLAN_GROUPS.find((g) => g.building === building && g.floors.includes(floor)) ?? null;
}

export interface UnitRow {
  kind: 'unit';
  /** รหัสที่แสดง เช่น "A101" หรือ "A819–820" */
  code: string;
  /** เลขท้ายห้องสองหลัก ใช้หาป้ายบนผัง */
  suffix: string;
  sqm: number | null;
  /** "Studio" | "1 Bedroom" | "2 Bedroom" | ข้อความจากระบบ */
  type: string;
  tq: number | null;
  fq: number | null;
  sold: boolean;
  /** สีของห้องบนผัง (hex ไม่มี #) — ว่างเมื่อไม่มีผัง */
  color: string;
  /** มีป้ายบนผังหรือไม่ */
  onPlan: boolean;
}

export interface LobbyRow {
  kind: 'lobby';
  /** เช่น "104–109" */
  label: string;
}

export type ReportRow = UnitRow | LobbyRow;

export interface FloorReport {
  project: ReportProject;
  /** ชื่อตึก (ว่างได้สำหรับบ้านจัดสรร) */
  building: string;
  /** 0 = ไม่มีชั้น (บ้านจัดสรร) */
  floor: number;
  /** หัวข้อหน้า เช่น "Building A – Floor 3" หรือ "Houses 1–24" */
  title: string;
  /** รูปผังที่ใช้แทนเมื่อไม่มีผังพร้อมป้ายราคา (โครงการอื่นที่ไม่ใช่ LOVEIT) — ไม่มีป้ายราคาบนรูป */
  planImage?: string;
  /** หน่วยของคอลัมน์ขนาด */
  sizeUnit: 'm²' | 'sq.w';
  rows: ReportRow[];
  plan: PlanGroup | null;
  /** มีราคาที่เป็นทศนิยม — ตารางแสดง 2 ตำแหน่งทั้งชั้น */
  decimals: boolean;
  /** ห้องที่ไม่มีบนผัง (แสดงในตารางอย่างเดียว) */
  offPlan: string[];
  /** ห้องรวม เช่น "B408–409" — ใช้เขียนหมายเหตุ */
  combined: { code: string; sqm: number | null }[];
}

export interface PriceReport {
  project: ReportProject;
  floors: FloorReport[];
  units: number;
  sold: number;
  available: number;
}

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** ขนาดห้องเป็นตัวเลข — SizeValue ก่อน แล้วค่อยอ่านจาก Size ("26SQM", "71.44 sqm") */
export function roomSqm(room: Pick<Room, 'Size' | 'SizeValue'>): number | null {
  const v = num(room.SizeValue);
  if (v) return v;
  const m = String(room.Size ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? num(m[0]) : null;
}

/** ประเภทห้องสำหรับรายงาน — จำนวนห้องนอนจากแม่แบบก่อน แล้วค่อยอ่านจากชื่อแบบห้อง */
export function roomTypeLabel(room: Pick<Room, 'Type' | 'Bedrooms'>): string {
  const b = room.Bedrooms;
  if (typeof b === 'number' && Number.isFinite(b) && b >= 0) return b === 0 ? 'Studio' : `${b} Bedroom`;
  const t = String(room.Type ?? '').trim();
  const lower = t.toLowerCase().replace(/\s+/g, '');
  if (lower.includes('studio')) return 'Studio';
  const m = lower.match(/(\d)bed/);
  if (m) return `${m[1]} Bedroom`;
  return t;
}

/** ล็อบบี้ / พื้นที่ส่วนกลางที่ไม่ใช่ห้องขาย */
export function isLobby(room: Pick<Room, 'Type' | 'Size' | 'SizeValue'>): boolean {
  if (/lobby/i.test(String(room.Type ?? ''))) return true;
  return roomSqm(room) === null;
}

/** ห้องว่างที่แสดงราคา — สถานะอื่นทั้งหมดแสดงเป็น SOLD */
export const isAvailable = (room: Pick<Room, 'Status'>) => String(room.Status ?? '').trim().toLowerCase() === 'available';

/** แยกเลขห้อง "A819-820" → { first: 819, last: 820 } */
export function parseRoomNumber(raw: unknown): { first: number; last: number | null } | null {
  const m = String(raw ?? '').match(/(\d{3,4})(?:\s*[-–]\s*(\d{3,4}))?/);
  if (!m) return null;
  return { first: Number(m[1]), last: m[2] ? Number(m[2]) : null };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * สร้างรายงานจากห้องของ LOVEIT ที่ผู้ใช้มองเห็น
 * ห้องของโครงการอื่น หรือของตึกที่ไม่ใช่ A–D ถูกข้าม
 */
export function buildPriceReport(rooms: Room[], buildings?: LoveitBuilding[]): PriceReport {
  const byFloor = new Map<string, { building: LoveitBuilding; floor: number; items: { n: number; last: number | null; room: Room }[] }>();
  for (const room of rooms) {
    const b = loveitBuilding(room.Building);
    if (!b || (buildings && !buildings.includes(b))) continue;
    const parsed = parseRoomNumber(room.Room);
    if (!parsed) continue;
    const floor = Number.parseInt(String(room.Floor ?? ''), 10) || Math.floor(parsed.first / 100);
    const key = `${b}:${floor}`;
    if (!byFloor.has(key)) byFloor.set(key, { building: b, floor, items: [] });
    byFloor.get(key)!.items.push({ n: parsed.first, last: parsed.last, room });
  }

  const floors: FloorReport[] = [];
  let units = 0;
  let sold = 0;
  for (const { building, floor, items } of byFloor.values()) {
    items.sort((a, b) => a.n - b.n || (a.last ?? 0) - (b.last ?? 0));
    const plan = planGroupFor(building, floor);
    const rows: ReportRow[] = [];
    const offPlan: string[] = [];
    const combined: FloorReport['combined'] = [];
    const usedTags = new Set<string>();
    let lobbyStart: number | null = null;
    let lobbyEnd: number | null = null;
    const flushLobby = () => {
      if (lobbyStart === null) return;
      rows.push({ kind: 'lobby', label: lobbyEnd !== null && lobbyEnd !== lobbyStart ? `${lobbyStart}–${lobbyEnd}` : String(lobbyStart) });
      lobbyStart = lobbyEnd = null;
    };
    for (const { n, last, room } of items) {
      if (isLobby(room)) {
        if (lobbyStart === null) lobbyStart = n;
        lobbyEnd = last ?? n;
        continue;
      }
      flushLobby();
      const suffix = pad2(n % 100);
      const code = `${building}${n}${last ? `–${last}` : ''}`;
      const onPlan = !!plan?.tags[suffix] && !usedTags.has(suffix);
      if (onPlan) usedTags.add(suffix);
      else offPlan.push(code);
      const available = isAvailable(room);
      const sqm = roomSqm(room);
      if (last) combined.push({ code, sqm });
      units += 1;
      if (!available) sold += 1;
      rows.push({
        kind: 'unit',
        code,
        suffix,
        sqm,
        type: roomTypeLabel(room),
        tq: available ? num(room.PriceTQ) ?? num(room.PriceTC) : null,
        fq: available ? num(room.PriceFQ) : null,
        sold: !available,
        color: plan?.colors[suffix] ?? '',
        onPlan,
      });
    }
    flushLobby();
    const decimals = rows.some((r) => r.kind === 'unit' && [r.tq, r.fq].some((v) => v !== null && Math.round(v * 100) % 100 !== 0));
    floors.push({ project: REPORT_PROJECTS.loveit, building, floor, title: `Building ${building} – Floor ${floor}`, sizeUnit: 'm²', rows, plan, decimals, offPlan, combined });
  }
  floors.sort((a, b) => a.building.localeCompare(b.building) || a.floor - b.floor);
  return { project: REPORT_PROJECTS.loveit, floors, units, sold, available: units - sold };
}

/** ราคาในตาราง — มีทศนิยมก็แสดง 2 ตำแหน่ง */
export const formatTablePrice = (v: number | null, decimals: boolean) =>
  v === null ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 });

/** ราคาบนผัง — ปัดเป็นบาทเต็มเสมอ */
export const formatPlanPrice = (v: number | null) => (v === null ? '–' : Math.round(v).toLocaleString('en-US'));

/** ขนาดห้อง — จำนวนเต็มไม่มีทศนิยม */
export const formatSqm = (v: number | null) => (v === null ? '' : Number.isInteger(v) ? String(v) : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));

/** ป้ายแถบประเภทบนผัง เช่น "1 Bed · 30 m²" */
export const planTypeLabel = (row: UnitRow) => {
  const t = row.type.replace(/Bedroom/, 'Bed');
  return row.sqm === null ? t : `${t} · ${formatSqm(row.sqm)} m²`;
};

/** หมายเหตุใต้ผังของชั้นนี้ */
export function floorNotes(f: FloorReport): string[] {
  const notes: string[] = [];
  for (const c of f.combined) notes.push(`${c.code.slice(1)} is one combined unit${c.sqm ? ` of ${formatSqm(c.sqm)} m²` : ''}.`);
  if (f.offPlan.length) notes.push(`Not shown on the floor plan: ${f.offPlan.join(', ')}.`);
  return notes;
}
