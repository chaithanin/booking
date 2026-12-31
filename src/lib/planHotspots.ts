import type { Room } from '../types';
import { LOVEIT_MAP, LUMINA_MAP } from '../constants';
import { MARINA_MAP, getMarinaPlanKey, isMarinaRoom, marinaUnit, isInactiveMarinaRoom } from '../marina';
import { getOlympusFloorMap, isOlympusRoom, parseOlympusRoom } from '../olympus';
import { getHarmoniaFloorMap, isHarmoniaRoom, harmoniaFloor } from '../harmonia';
import { TOWER_MAP } from './towerPlanMap';
import { PRATUMNAK_MAP } from './pratumnakPlanMap';
import { CLOUD_MAP } from './cloudPlanMap';
import { TROPICANA_MAP } from './tropicanaPlanMap';
import { PARADISE_MAP } from './paradisePlanMap';
import { projectPlanSetOf } from './projectPlans';
import { parseRoomCode } from './utils';

/**
 * จุดกดบนแปลน (floor plan / master plan) ในหน้ารายละเอียดห้อง — กดที่ห้องบนแปลนแล้วเปิดห้องนั้น
 *
 * ใช้พิกัดชุดเดียวกับหน้าแผนผังแบบกดได้ในหน้าหลัก (constants.ts) และภาพแปลนชุดเดียวกัน
 * จึงตรงกับภาพที่แสดง: LOVEIT = แปลนชั้นของตึกนั้น, Lumina = ผังโครงการ (ภาพเดียวกับผังบ้าน)
 * Olympus = แปลนอาคาร (ภาพเดียวต่ออาคาร) · Marina = แปลนของช่วงชั้นนั้น (เลือกแปลนด้วยวิธีเดียวกับภาพที่แสดง)
 * City Garden Tower / Pratumnak / The Cloud / Tropicana / Paradise = แปลนของช่วงชั้นนั้น (พิกัดจากป้ายเลขห้องบนภาพ — towerPlanMap.ts, pratumnakPlanMap.ts)
 * Harmonia = ผังชั้นรวม 4 อาคาร (/HARMONIA/F*.jpg — หน้ารายละเอียดห้องใช้ภาพนี้ เพราะเป็นภาพที่มีพิกัดห้อง)
 * โครงการที่ยังไม่มีพิกัดห้องบนภาพ จะไม่มีจุดกด (ภาพแสดงตามเดิม) — เพิ่มได้โดยเพิ่มพิกัดที่นี่
 */
export type PlanCoord = { x: number; y: number };
export type PlanHotspot = { room: Room; x: number; y: number };

const norm = (id: unknown) => String(id ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
const digits = (id: string) => id.replace(/[^0-9]/g, '');
const up = (v: unknown) => String(v ?? '').toUpperCase().trim();

const isLoveIt = (r: Room) => {
  const p = up(r.Project);
  return p.includes('LOVEIT') || p.includes('LOVE IT');
};
/** แปลนที่ใช้ภาพต่อช่วงชั้น (PROJECT_PLAN_SETS) และมีพิกัดห้องในระบบแล้ว — key ภายในแต่ละภาพ = ตัวระบุยูนิตของโครงการนั้น */
const unit2 = (r: Room) => String(parseRoomCode(r).unit).padStart(2, '0');
const PLAN_SET_MAPS: Record<string, { maps: Record<string, Record<string, PlanCoord>>; unitKey: (r: Room) => string }> = {
  TOWER: { maps: TOWER_MAP, unitKey: unit2 },
  CLOUD: { maps: CLOUD_MAP, unitKey: unit2 },
  TROPICANA: { maps: TROPICANA_MAP, unitKey: unit2 },
  PARADISE: { maps: PARADISE_MAP, unitKey: unit2 },
  // Pratumnak มี 2 อาคาร (A/B) ในแปลนเดียวกัน: B810 → "B10"
  PRATUMNAK: { maps: PRATUMNAK_MAP, unitKey: (r) => `${parseRoomCode(r).prefix.slice(0, 1) || up(r.Building).slice(0, 1)}${unit2(r)}` },
};
const planSetFolder = (r: Room) => projectPlanSetOf(String(r.Project ?? ''))?.folder ?? '';
const isLumina = (r: Room) => up(r.Project).includes('LUMINA');

/** พิกัดของห้องนี้ในแผนที่ (ตรงรหัสห้องก่อน ไม่ตรงค่อยเทียบตัวเลขล้วน เหมือนหน้าแผนผังหลัก) */
export const findCoord = (map: Record<string, PlanCoord>, roomCode: unknown): PlanCoord | undefined => {
  const direct = map[String(roomCode ?? '')];
  if (direct) return direct;
  const key = norm(roomCode);
  const entry = Object.entries(map).find(([k]) => norm(k) === key || (digits(norm(k)) && digits(norm(k)) === digits(key)));
  return entry?.[1];
};

/** ห้องที่กดได้บนแปลนชนิดนี้ของห้อง `current` ([] = ไม่มีพิกัด ไม่ต้องแสดงจุดกด) */
export const unitPlanHotspots = (current: Room, allRooms: Room[] | undefined, kind: 'floor' | 'master'): PlanHotspot[] => {
  if (!allRooms?.length) return [];
  let map: Record<string, PlanCoord> | undefined;
  let scope: (r: Room) => boolean;
  if (kind === 'floor' && isLoveIt(current)) {
    const b = up(current.Building);
    map = LOVEIT_MAP[b]?.[String(parseInt(String(current.Floor), 10))];
    scope = (r) => isLoveIt(r) && up(r.Building) === b && String(parseInt(String(r.Floor), 10)) === String(parseInt(String(current.Floor), 10));
  } else if (kind === 'floor' && isMarinaRoom(current)) {
    // เลือกแปลนจากห้องนี้ เหมือน getFloorPlanUrl ที่ใช้แสดงภาพ — พิกัดจึงตรงกับภาพที่เห็น
    const floor = parseRoomCode(current).floor;
    const key = getMarinaPlanKey(floor, [marinaUnit(current)]);
    const mm = key ? MARINA_MAP[key] : undefined;
    if (!mm) return [];
    const out: PlanHotspot[] = [];
    const seen = new Set<string>();
    for (const r of allRooms) {
      if (!isMarinaRoom(r) || isInactiveMarinaRoom(r) || parseRoomCode(r).floor !== floor) continue;
      const c = mm[marinaUnit(r)];
      const k = norm(r.Room);
      if (!c || seen.has(k)) continue;
      seen.add(k);
      out.push({ room: r, x: c.x, y: c.y });
    }
    return out;
  } else if (kind === 'floor' && PLAN_SET_MAPS[planSetFolder(current)]) {
    // เลือกแปลนจากชั้นของห้องนี้ ด้วยตารางช่วงชั้นเดียวกับภาพที่แสดง — พิกัดจึงตรงกับภาพที่เห็น
    const folder = planSetFolder(current);
    const { maps, unitKey } = PLAN_SET_MAPS[folder];
    const floor = parseRoomCode(current).floor;
    const plan = projectPlanSetOf(String(current.Project))?.plans.find((p) => floor >= p.from && floor <= p.to);
    const pm = plan ? maps[plan.key] : undefined;
    if (!pm) return [];
    const out: PlanHotspot[] = [];
    const seen = new Set<string>();
    for (const r of allRooms) {
      if (planSetFolder(r) !== folder || parseRoomCode(r).floor !== floor) continue;
      const c = pm[unitKey(r)];
      const k = norm(r.Room);
      if (!c || seen.has(k)) continue;
      seen.add(k);
      out.push({ room: r, x: c.x, y: c.y });
    }
    return out;
  } else if (kind === 'floor' && isHarmoniaRoom(current)) {
    // ผังชั้นเดียวมีครบ 4 อาคาร — จุดกดคือห้องทุกอาคารของชั้นเดียวกัน
    const floor = harmoniaFloor(current);
    const sameFloor = allRooms.filter((r) => isHarmoniaRoom(r) && harmoniaFloor(r) === floor);
    const m = getHarmoniaFloorMap(floor, sameFloor);
    return sameFloor.flatMap((r) => { const c = m[String(r.Room)]; return c ? [{ room: r, x: c.x, y: c.y }] : []; });
  } else if (kind === 'floor' && isOlympusRoom(current)) {
    // ภาพเดียวต่ออาคาร (ทุกชั้นผังเหมือนกัน) — จุดกดคือห้องของชั้นเดียวกันในอาคารนั้น
    const cur = parseOlympusRoom(current);
    if (!cur.building) return [];
    const sameFloor = allRooms.filter((r) => isOlympusRoom(r) && parseOlympusRoom(r).building === cur.building && parseOlympusRoom(r).floor === cur.floor);
    const m = getOlympusFloorMap(cur.building, sameFloor);
    return sameFloor.flatMap((r) => { const c = m[String(r.Room)]; return c ? [{ room: r, x: c.x, y: c.y }] : []; });
  } else if (isLumina(current)) {
    // ภาพ Lumina ภาพเดียวเป็นทั้งผังโครงการและแปลนที่ตั้ง (แสดงเป็น "ผังโครงการ")
    map = LUMINA_MAP;
    scope = isLumina;
  } else {
    return [];
  }
  if (!map) return [];
  const seen = new Set<string>();
  const out: PlanHotspot[] = [];
  for (const r of allRooms) {
    if (!scope(r)) continue;
    const c = findCoord(map, r.Room);
    if (!c) continue;
    const k = norm(r.Room);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ room: r, x: c.x, y: c.y });
  }
  return out;
};
