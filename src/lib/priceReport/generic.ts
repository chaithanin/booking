import type { Room } from '../../types';
import { getMarinaPlanUrl } from '../../marina';
import { isAvailable, roomSqm, roomTypeLabel, type FloorReport, type PriceReport, type ReportRow, type UnitRow } from './model';
import { REPORT_PROJECTS, reportProjectOf, type ReportProject, type ReportProjectId } from './projects';

/**
 * รายงานราคาของโครงการอื่นนอกจาก LOVEIT (Lumina / Marina / Olympus / Harmonia)
 *
 * หน้าตาและกติกาเดียวกับของ LOVEIT: ห้องที่ไม่ใช่ Available แสดงเป็น SOLD ไม่แสดงราคา, ข้อมูลมาจากห้องในระบบ ณ ตอนเปิด
 * ต่างกันที่ไม่มีป้ายราคาทับบนผัง (ตำแหน่งป้ายของ LOVEIT วางมือบนผังแต่ละชั้น) — ใส่รูปผังของโครงการไว้ข้างตารางแทน
 *   - Lumina: บ้านจัดสรรไม่มีชั้น แบ่งหน้าตามจำนวนแถว ใช้ผังโครงการแผ่นเดียวทุกหน้า
 *   - Marina: ผังรายชั้นตามที่ระบบใช้อยู่แล้ว (getMarinaPlanUrl)
 *   - Olympus / Harmonia: ยังไม่มีผังรายชั้นเป็นไฟล์ในระบบ จึงเป็นตารางอย่างเดียว
 */

/** จำนวนแถวสูงสุดต่อหน้า A3 (แถวละ 8.55 มม.) */
export const MAX_ROWS_PER_PAGE = 26;

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** เรียงรหัสห้อง/บ้านตามตัวเลขก่อนแล้วค่อยตามตัวอักษร (A9 มาก่อน A10, 2 มาก่อน 10) */
export const compareCodes = (a: string, b: string): number => {
  const na = Number(String(a).replace(/[^0-9]/g, '')) || 0;
  const nb = Number(String(b).replace(/[^0-9]/g, '')) || 0;
  return na - nb || String(a).localeCompare(String(b), 'en', { numeric: true });
};

/** ชื่อตึกสำหรับหัวข้อ — ตัดคำซ้ำ "Building" ให้เหลือชื่อตึกสั้นๆ ("BUILDING A" → "A") */
export const buildingLabel = (raw: unknown): string => {
  const s = String(raw ?? '').trim();
  return s.replace(/^building\s+/i, '').trim();
};

/** หน่วยคอลัมน์ขนาด — บ้านจัดสรรบอกเป็นตารางวา (sq.w) เว้นแต่ข้อมูลระบุเป็นตารางเมตรชัดเจน */
export function sizeUnitFor(project: ReportProject, rooms: Pick<Room, 'Size'>[]): 'm²' | 'sq.w' {
  const text = rooms.map((r) => String(r.Size ?? '')).join(' ');
  if (/sq\.?\s*w|ตร\.?\s*ว/i.test(text)) return 'sq.w';
  if (project.kind === 'house') return /sq\.?\s*m|sqm|m²|ตร\.?\s*ม/i.test(text) ? 'm²' : 'sq.w';
  return 'm²';
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** แบ่งแถวเป็นหน้าๆ ละไม่เกิน `max` แถว โดยให้แต่ละหน้ามีจำนวนใกล้เคียงกัน (ไม่ให้เหลือหน้าท้ายสั้นๆ) */
export function paginate<T>(items: T[], max = MAX_ROWS_PER_PAGE): T[][] {
  if (items.length <= max) return [items];
  const pages = Math.ceil(items.length / max);
  return chunk(items, Math.ceil(items.length / pages));
}

interface BuildOptions {
  /** ตึกที่ต้องการ (ไม่ระบุ = ทุกตึก) */
  buildings?: string[];
}

/** ห้องที่นำมาทำรายงานของโครงการนี้ */
export const roomsOfProject = (rooms: Room[], id: ReportProjectId) => rooms.filter((r) => reportProjectOf(r) === id);

export function buildGenericPriceReport(rooms: Room[], id: ReportProjectId, opts: BuildOptions = {}): PriceReport {
  const project = REPORT_PROJECTS[id];
  const mine = roomsOfProject(rooms, id).filter((r) => String(r.Room ?? '').trim());
  const sizeUnit = sizeUnitFor(project, mine);

  const groups = new Map<string, { building: string; floor: number; rooms: Room[] }>();
  for (const r of mine) {
    const building = project.kind === 'house' ? '' : buildingLabel(r.Building);
    if (opts.buildings && !opts.buildings.includes(building)) continue;
    const floor = project.kind === 'house' ? 0 : Number.parseInt(String(r.Floor ?? ''), 10) || 0;
    const key = `${building}|${floor}`;
    if (!groups.has(key)) groups.set(key, { building, floor, rooms: [] });
    groups.get(key)!.rooms.push(r);
  }

  const floors: FloorReport[] = [];
  let units = 0;
  let sold = 0;
  const ordered = [...groups.values()].sort((a, b) => a.building.localeCompare(b.building, 'en', { numeric: true }) || a.floor - b.floor);
  for (const g of ordered) {
    const sorted = g.rooms.slice().sort((a, b) => compareCodes(String(a.Room), String(b.Room)));
    const rows: ReportRow[] = [];
    let lobby: string[] = [];
    const flushLobby = () => {
      if (!lobby.length) return;
      rows.push({ kind: 'lobby', label: lobby.length > 1 ? `${lobby[0]}–${lobby[lobby.length - 1]}` : lobby[0] });
      lobby = [];
    };
    for (const room of sorted) {
      const code = String(room.Room).trim();
      if (/lobby/i.test(String(room.Type ?? ''))) {
        lobby.push(code);
        continue;
      }
      flushLobby();
      const available = isAvailable(room);
      units += 1;
      if (!available) sold += 1;
      const row: UnitRow = {
        kind: 'unit',
        code,
        suffix: '',
        sqm: roomSqm(room),
        type: roomTypeLabel(room),
        tq: available ? num(room.PriceTQ) ?? num(room.PriceTC) : null,
        fq: available ? num(room.PriceFQ) : null,
        sold: !available,
        color: '',
        onPlan: false,
      };
      rows.push(row);
    }
    flushLobby();

    const planImage =
      project.id === 'lumina' ? '/LUMINA/Lumina.jpg'
      : project.id === 'marina' ? getMarinaPlanUrl(g.floor, sorted.map((r) => String(r.Room ?? '').replace(/[^0-9]/g, '').slice(-2).padStart(2, '0')))
      : undefined;

    const pages = paginate(rows);
    pages.forEach((pageRows, i) => {
      const firstCode = pageRows.find((r): r is UnitRow => r.kind === 'unit')?.code ?? '';
      const lastCode = [...pageRows].reverse().find((r): r is UnitRow => r.kind === 'unit')?.code ?? '';
      const base =
        project.kind === 'house'
          ? `Houses ${firstCode}${lastCode && lastCode !== firstCode ? `–${lastCode}` : ''}`
          : `${g.building ? `Building ${g.building} – ` : ''}${g.floor ? `Floor ${g.floor}` : project.name}`;
      const decimals = pageRows.some((r) => r.kind === 'unit' && [r.tq, r.fq].some((v) => v !== null && Math.round(v * 100) % 100 !== 0));
      floors.push({
        project,
        building: g.building,
        floor: g.floor,
        title: project.kind === 'condo' && pages.length > 1 ? `${base} (${i + 1}/${pages.length})` : base,
        planImage,
        sizeUnit,
        rows: pageRows,
        plan: null,
        decimals,
        offPlan: [],
        combined: [],
      });
    });
  }
  return { project, floors, units, sold, available: units - sold };
}
