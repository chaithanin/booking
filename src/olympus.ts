import { RoomMap } from "./types";

/**
 * OLYMPUS CITY GARDEN — แปลนอาคาร (public/OLYMPUS/<BUILDING>.jpg ใช้ภาพเดียวทุกชั้น) และพิกัดจุดห้องบนแปลน (% ของกว้าง/สูง)
 * 6 อาคาร: APOLLO (A), BARCELON (B), CORSICA (C), DELOS (D), EDEN (E), FLORENCE (F) — A/C/D/F มีห้อง 01-25, B/E มี 01-17
 * key พิกัด = เลขห้อง 2 หลัก (A109 → "09"); พิกัดสร้างจากป้ายเลขห้องในภาพแปลน (OCR + ตรวจด้วยตา)
 * แปลนยูนิต: public/OLYMPUS/<BUILDING>-1BR-A.jpg, -1BR-B.jpg, -2BR-A.jpg (มีเฉพาะ APOLLO / BARCELON / CORSICA)
 */
export const OLYMPUS_PROJECT_NAME = "OLYMPUS CITY GARDEN";
export const OLYMPUS_PLAN_BASE = "/OLYMPUS";
export const OLYMPUS_FLOORS = [1, 2, 3, 4, 5, 6, 7, 8];

export const OLYMPUS_BUILDINGS: { letter: string; name: string; aliases: string[] }[] = [
  { letter: "A", name: "APOLLO", aliases: ["APOLLO", "APL"] },
  { letter: "B", name: "BARCELON", aliases: ["BARCELON", "BARCELONA", "BCN"] },
  { letter: "C", name: "CORSICA", aliases: ["CORSICA", "CSC"] },
  { letter: "D", name: "DELOS", aliases: ["DELOS", "DLS"] },
  { letter: "E", name: "EDEN", aliases: ["EDEN", "EDN"] },
  { letter: "F", name: "FLORENCE", aliases: ["FLORENCE", "FLR"] },
];

export const OLYMPUS_MAP: { [building: string]: RoomMap } = {
  APOLLO: {
    "01": { x: 39.59, y: 40.25 },
    "02": { x: 32.39, y: 38.44 },
    "03": { x: 27.69, y: 37.71 },
    "04": { x: 20.2, y: 36.33 },
    "05": { x: 15.38, y: 35.95 },
    "06": { x: 8.67, y: 35.77 },
    "07": { x: 10.53, y: 22.42 },
    "08": { x: 21.44, y: 22.42 },
    "09": { x: 27.35, y: 23.93 },
    "10": { x: 33.7, y: 24.91 },
    "11": { x: 40.24, y: 25.77 },
    "12": { x: 46.34, y: 28.18 },
    "13": { x: 52.76, y: 30.25 },
    "14": { x: 58.74, y: 33.2 },
    "15": { x: 64.68, y: 35.87 },
    "16": { x: 70.2, y: 39.41 },
    "17": { x: 75.97, y: 42.73 },
    "18": { x: 81.63, y: 46.92 },
    "19": { x: 87.36, y: 51.61 },
    "20": { x: 86.05, y: 67.08 },
    "21": { x: 79.63, y: 61.65 },
    "22": { x: 75.35, y: 57.6 },
    "23": { x: 68.3, y: 53.08 },
    "24": { x: 63.78, y: 49.59 },
    "25": { x: 56.08, y: 46.45 },
  },
  BARCELON: {
    "01": { x: 60.77, y: 38.4 },
    "02": { x: 67.27, y: 38.63 },
    "03": { x: 73.72, y: 38.63 },
    "04": { x: 80.97, y: 39.09 },
    "05": { x: 81.22, y: 51.9 },
    "06": { x: 67.16, y: 54.01 },
    "07": { x: 60.74, y: 54.01 },
    "08": { x: 53.76, y: 54.01 },
    "09": { x: 47.24, y: 53.62 },
    "10": { x: 40.37, y: 54.01 },
    "11": { x: 33.79, y: 53.62 },
    "12": { x: 26.62, y: 53.73 },
    "13": { x: 19.89, y: 53.62 },
    "14": { x: 19.89, y: 38.4 },
    "15": { x: 26.7, y: 38.4 },
    "16": { x: 33.74, y: 38.54 },
    "17": { x: 40.61, y: 38.54 },
  },
  CORSICA: {
    "01": { x: 58.93, y: 42.94 },
    "02": { x: 66.94, y: 39.88 },
    "03": { x: 70.96, y: 37.29 },
    "04": { x: 79.65, y: 32.15 },
    "05": { x: 82.84, y: 29.47 },
    "06": { x: 90.81, y: 22.38 },
    "07": { x: 94.84, y: 32.15 },
    "08": { x: 87.57, y: 40.15 },
    "09": { x: 81.95, y: 44.42 },
    "10": { x: 74.62, y: 49.72 },
    "11": { x: 69.1, y: 52.85 },
    "12": { x: 61.88, y: 56.69 },
    "13": { x: 56.11, y: 59.3 },
    "14": { x: 48.9, y: 61.6 },
    "15": { x: 42.65, y: 63.17 },
    "16": { x: 35.27, y: 64.66 },
    "17": { x: 29.25, y: 65.84 },
    "18": { x: 21.58, y: 67.03 },
    "19": { x: 10.13, y: 66.87 },
    "20": { x: 7.64, y: 53.01 },
    "21": { x: 15.93, y: 52.52 },
    "22": { x: 20.34, y: 52.3 },
    "23": { x: 29.28, y: 51.29 },
    "24": { x: 33.67, y: 50.83 },
    "25": { x: 41.95, y: 49.08 },
  },
  DELOS: {
    "01": { x: 59.88, y: 48.94 },
    "02": { x: 67.27, y: 51.34 },
    "03": { x: 71.82, y: 52.26 },
    "04": { x: 79.39, y: 53.64 },
    "05": { x: 83.79, y: 53.62 },
    "06": { x: 91.68, y: 54.93 },
    "07": { x: 89.05, y: 68.46 },
    "08": { x: 78.21, y: 67.08 },
    "09": { x: 71.37, y: 65.79 },
    "10": { x: 65.78, y: 64.46 },
    "11": { x: 58.87, y: 62.43 },
    "12": { x: 53.28, y: 60.45 },
    "13": { x: 46.31, y: 57.64 },
    "14": { x: 40.99, y: 55.39 },
    "15": { x: 34.08, y: 51.34 },
    "16": { x: 28.55, y: 48.22 },
    "17": { x: 21.79, y: 43.09 },
    "18": { x: 16.54, y: 38.54 },
    "19": { x: 9.77, y: 30.76 },
    "20": { x: 14.78, y: 20.21 },
    "21": { x: 21.45, y: 27.24 },
    "22": { x: 25.32, y: 30.67 },
    "23": { x: 32.87, y: 36.28 },
    "24": { x: 37.22, y: 38.67 },
    "25": { x: 44.27, y: 42.54 },
  },
  EDEN: {
    "01": { x: 40.61, y: 52.3 },
    "02": { x: 34.6, y: 52.3 },
    "03": { x: 27.44, y: 52.15 },
    "04": { x: 20.27, y: 50.83 },
    "05": { x: 20.23, y: 37.98 },
    "06": { x: 34.71, y: 36.2 },
    "07": { x: 40.79, y: 36.2 },
    "08": { x: 47.76, y: 36.1 },
    "09": { x: 53.9, y: 36.1 },
    "10": { x: 60.59, y: 36.2 },
    "11": { x: 67.22, y: 36.2 },
    "12": { x: 73.69, y: 36.1 },
    "13": { x: 81.22, y: 36.1 },
    "14": { x: 80.21, y: 52.3 },
    "15": { x: 73.69, y: 52.3 },
    "16": { x: 67.02, y: 52.3 },
    "17": { x: 60.59, y: 52.15 },
  },
  FLORENCE: {
    "01": { x: 44.89, y: 45.44 },
    "02": { x: 38.02, y: 48.25 },
    "03": { x: 33.61, y: 51.29 },
    "04": { x: 27.31, y: 55.89 },
    "05": { x: 23.34, y: 59.67 },
    "06": { x: 16.92, y: 65.24 },
    "07": { x: 13.33, y: 54.42 },
    "08": { x: 18.92, y: 47.79 },
    "09": { x: 24.14, y: 43.0 },
    "10": { x: 30.11, y: 38.72 },
    "11": { x: 35.36, y: 35.64 },
    "12": { x: 41.89, y: 32.14 },
    "13": { x: 47.88, y: 29.69 },
    "14": { x: 54.01, y: 27.21 },
    "15": { x: 60.01, y: 25.14 },
    "16": { x: 66.71, y: 23.11 },
    "17": { x: 73.2, y: 21.55 },
    "18": { x: 79.83, y: 20.63 },
    "19": { x: 91.02, y: 19.94 },
    "20": { x: 93.51, y: 34.21 },
    "21": { x: 85.91, y: 34.21 },
    "22": { x: 80.97, y: 34.35 },
    "23": { x: 73.55, y: 35.73 },
    "24": { x: 68.68, y: 36.56 },
    "25": { x: 61.36, y: 38.58 },
  },
};

/** ชื่ออาคารมาตรฐาน (APOLLO …) จากชื่อที่บันทึกไว้ (APOLLO / Barcelona / BUILDING A / A) หรือจากรหัสห้อง (A109 → APOLLO) */
export function olympusBuildingOf(r: any): string {
  const b = String(r?.Building || "").toUpperCase().trim();
  const byName = OLYMPUS_BUILDINGS.find((x) => x.aliases.some((a) => b.includes(a)));
  if (byName) return byName.name;
  const m = b.match(/(?:^|\s)([A-F])$/);
  if (m) return OLYMPUS_BUILDINGS.find((x) => x.letter === m[1])!.name;
  const room = String(r?.Room || "").toUpperCase().trim();
  const rm = room.match(/^([A-F])\d/);
  return rm ? OLYMPUS_BUILDINGS.find((x) => x.letter === rm[1])!.name : "";
}

/** แยกรหัสห้อง: "A109" → { building: "APOLLO", floor: 1, units: ["09"] }, "A809-810" → units ["09", "10"]; รหัสเลขล้วน "109" ใช้ Building/Floor ของแถว */
export function parseOlympusRoom(r: any): { building: string; floor: number; units: string[] } {
  const building = olympusBuildingOf(r);
  const room = String(r?.Room || "").toUpperCase().trim();
  const parts = room.replace(/^[A-Z]+/, "").split(/[-/]/).map((p) => p.replace(/[^0-9]/g, "")).filter(Boolean);
  const first = parts[0] || "";
  let floor = first.length >= 3 ? parseInt(first.slice(0, -2), 10) : parseInt(String(r?.Floor || "").replace(/[^0-9]/g, ""), 10);
  if (isNaN(floor)) floor = 0;
  return { building, floor, units: parts.map((p) => p.slice(-2).padStart(2, "0")) };
}

export const olympusFloor = (r: any): number => parseOlympusRoom(r).floor;

export function getOlympusPlanUrl(building: string): string | undefined {
  const b = OLYMPUS_BUILDINGS.find((x) => x.name === building.toUpperCase() || x.aliases.some((a) => building.toUpperCase().includes(a)));
  return b ? `${OLYMPUS_PLAN_BASE}/${b.name}.jpg` : undefined;
}

/** พิกัดจุดห้องของอาคาร ใช้รหัสห้องเต็มเป็น key ให้ FloorPlan; ห้องรวมวางกึ่งกลาง; ป้ายสลับบน/ล่างตามเลขคู่/คี่ */
export function getOlympusFloorMap(building: string, rooms: any[]): RoomMap {
  const name = OLYMPUS_BUILDINGS.find((x) => x.name === building.toUpperCase() || x.aliases.some((a) => building.toUpperCase().includes(a)))?.name;
  const map = name ? OLYMPUS_MAP[name] || {} : {};
  const out: RoomMap = {};
  for (const r of rooms) {
    const { units } = parseOlympusRoom(r);
    const pts = units.map((u) => map[u]).filter(Boolean);
    if (!pts.length) continue;
    const x = Math.round((pts.reduce((s, p) => s + p.x, 0) / pts.length) * 100) / 100;
    const y = Math.round((pts.reduce((s, p) => s + p.y, 0) / pts.length) * 100) / 100;
    const even = units.length === 1 && parseInt(units[0], 10) % 2 === 0;
    out[String(r.Room)] = { x, y, lx: x, ly: Math.round((even ? y - 5.5 : y + 5) * 100) / 100 };
  }
  return out;
}

const TYPE_PLANS: Record<string, string[]> = {
  "1BR-A": ["APOLLO", "CORSICA"],
  "1BR-B": ["APOLLO", "BARCELON", "CORSICA"],
  "2BR-A": ["APOLLO", "BARCELON", "CORSICA"],
};

/**
 * รูปแปลนยูนิตของห้อง Olympus จากช่อง Type: 2 ห้องนอน → 2BR-A, 1 ห้องนอนแบบ B (มี "B"/"TYPE B"/"CORNER") → 1BR-B, 1 ห้องนอน/สตูดิโอ → 1BR-A
 * ใช้ภาพของอาคารนั้นถ้ามี ไม่มีก็ใช้ของ APOLLO (แบบเดียวกัน) — Type ว่างจะไม่แสดงรูป
 */
export function getOlympusRoomTypeImage(r: any): string | undefined {
  const t = String(r?.Type || "").toUpperCase().replace(/\s+/g, "");
  if (!t) return undefined;
  const { building, units } = parseOlympusRoom(r);
  let kind = "";
  if (/2BED|2BR|TWOBED|2ห้องนอน|^2(B|BD|RM)/.test(t) || units.length >= 2) kind = "2BR-A";
  else if (/1BED|1BR|ONEBED|1B|1ห้องนอน|^1(BD|RM)|STUDIO|^STD/.test(t)) kind = /TYPEB|1BRB|1BEDB|BEDROOMB|CORNER|-B$|_B$/.test(t) ? "1BR-B" : "1BR-A";
  if (!kind) return undefined;
  const have = TYPE_PLANS[kind];
  const b = have.includes(building) ? building : "APOLLO";
  return `${OLYMPUS_PLAN_BASE}/${b}-${kind}.jpg`;
}

export const isOlympusRoom = (r: any): boolean => {
  const p = String(r?.Project || "").toUpperCase();
  const b = String(r?.Building || "").toUpperCase();
  return p.includes("OLYMPUS") || p.includes("OPL") || b.includes("OLYMPUS") || OLYMPUS_BUILDINGS.some((x) => x.aliases.some((a) => b.includes(a)));
};
