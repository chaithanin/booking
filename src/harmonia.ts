import { RoomMap } from "./types";

/**
 * HARMONIA CITY GARDEN — แผนผังชั้น (public/HARMONIA/F<key>.jpg) และพิกัดจุดห้องบนแผนผัง (% ของกว้าง/สูง)
 * แผนผังหนึ่งภาพมีครบ 4 อาคาร: A = APUS (ล่างซ้าย), B = BELLA (ล่างขวา), C = CASTRO (บนซ้าย), D = DIAMOND (บนขวา)
 * key พิกัด = "<ตัวอักษรอาคาร>-<เลขห้อง 2 หลัก>" เช่น D209 → "D-09"
 * ชั้น 1: ตึก A/C มีห้อง 01-17 (ปลายตึกเป็นล็อบบี้), ตึก B/D มี 01-19; ชั้น 2-8: ทุกตึกมี 01-21
 * พิกัดสร้างจากตำแหน่งเลขห้องในภาพแปลน (OCR + fit ต่ออาคาร)
 */
export const HARMONIA_PROJECT_NAME = "HARMONIA CITY GARDEN";
export const HARMONIA_PLAN_BASE = "/HARMONIA";
export const HARMONIA_FLOORS = [1, 2, 3, 4, 5, 6, 7, 8];

export const HARMONIA_BUILDINGS: { letter: string; name: string }[] = [
  { letter: "A", name: "APUS" },
  { letter: "B", name: "BELLA" },
  { letter: "C", name: "CASTRO" },
  { letter: "D", name: "DIAMOND" },
];

export const HARMONIA_PLANS: { key: string; from: number; to: number }[] = [
  { key: "1", from: 1, to: 1 },
  { key: "2", from: 2, to: 2 },
  { key: "3-8", from: 3, to: 8 },
];

export const HARMONIA_MAP: { [planKey: string]: RoomMap } = {
  "1": {
    "A-01": { x: 25.67, y: 70.17 },
    "A-02": { x: 27.03, y: 70.08 },
    "A-03": { x: 32.25, y: 69.2 },
    "A-04": { x: 33.76, y: 69.11 },
    "A-05": { x: 38.23, y: 68.68 },
    "A-06": { x: 39.74, y: 68.59 },
    "A-07": { x: 45.82, y: 68.69 },
    "A-08": { x: 47.29, y: 68.6 },
    "A-09": { x: 47.32, y: 59.99 },
    "A-10": { x: 43.89, y: 59.34 },
    "A-11": { x: 42.39, y: 59.42 },
    "A-12": { x: 36.89, y: 59.75 },
    "A-13": { x: 35.38, y: 59.84 },
    "A-14": { x: 29.99, y: 60.73 },
    "A-15": { x: 28.49, y: 60.82 },
    "A-16": { x: 23.07, y: 62.0 },
    "A-17": { x: 21.56, y: 62.09 },
    "B-01": { x: 79.21, y: 69.93 },
    "B-02": { x: 77.84, y: 69.88 },
    "B-03": { x: 72.63, y: 69.12 },
    "B-04": { x: 71.13, y: 69.06 },
    "B-05": { x: 66.67, y: 68.72 },
    "B-06": { x: 65.17, y: 68.66 },
    "B-07": { x: 59.1, y: 68.88 },
    "B-08": { x: 57.64, y: 68.82 },
    "B-09": { x: 57.57, y: 60.41 },
    "B-10": { x: 60.98, y: 59.7 },
    "B-11": { x: 62.48, y: 59.75 },
    "B-12": { x: 67.97, y: 59.96 },
    "B-13": { x: 69.47, y: 60.02 },
    "B-14": { x: 74.85, y: 60.79 },
    "B-15": { x: 76.35, y: 60.85 },
    "B-16": { x: 81.76, y: 61.9 },
    "B-17": { x: 83.26, y: 61.95 },
    "B-18": { x: 88.73, y: 63.29 },
    "B-19": { x: 90.33, y: 63.35 },
    "C-01": { x: 25.43, y: 36.69 },
    "C-02": { x: 26.79, y: 36.71 },
    "C-03": { x: 31.99, y: 37.34 },
    "C-04": { x: 33.48, y: 37.37 },
    "C-05": { x: 37.93, y: 37.6 },
    "C-06": { x: 39.43, y: 37.63 },
    "C-07": { x: 45.48, y: 37.29 },
    "C-08": { x: 46.94, y: 37.32 },
    "C-09": { x: 47.09, y: 45.51 },
    "C-10": { x: 43.69, y: 46.27 },
    "C-11": { x: 42.2, y: 46.25 },
    "C-12": { x: 36.73, y: 46.16 },
    "C-13": { x: 35.23, y: 46.13 },
    "C-14": { x: 29.86, y: 45.5 },
    "C-15": { x: 28.37, y: 45.47 },
    "C-16": { x: 22.96, y: 44.57 },
    "C-17": { x: 21.47, y: 44.54 },
    "D-01": { x: 78.71, y: 33.02 },
    "D-02": { x: 77.36, y: 33.22 },
    "D-03": { x: 72.19, y: 34.56 },
    "D-04": { x: 70.7, y: 34.79 },
    "D-05": { x: 66.27, y: 35.63 },
    "D-06": { x: 64.78, y: 35.86 },
    "D-07": { x: 58.73, y: 36.34 },
    "D-08": { x: 57.28, y: 36.56 },
    "D-09": { x: 57.46, y: 44.8 },
    "D-10": { x: 60.88, y: 45.11 },
    "D-11": { x: 62.37, y: 44.88 },
    "D-12": { x: 67.82, y: 44.05 },
    "D-13": { x: 69.31, y: 43.82 },
    "D-14": { x: 74.64, y: 42.46 },
    "D-15": { x: 76.13, y: 42.23 },
    "D-16": { x: 81.49, y: 40.59 },
    "D-17": { x: 82.98, y: 40.36 },
    "D-18": { x: 88.39, y: 38.43 },
    "D-19": { x: 89.98, y: 38.19 },
  },
  "2": {
    "A-01": { x: 25.46, y: 70.21 },
    "A-02": { x: 26.8, y: 70.13 },
    "A-03": { x: 31.93, y: 69.24 },
    "A-04": { x: 33.41, y: 69.15 },
    "A-05": { x: 37.8, y: 68.71 },
    "A-06": { x: 39.28, y: 68.62 },
    "A-07": { x: 45.26, y: 68.72 },
    "A-08": { x: 46.7, y: 68.63 },
    "A-09": { x: 46.75, y: 59.91 },
    "A-10": { x: 43.38, y: 59.24 },
    "A-11": { x: 41.91, y: 59.33 },
    "A-12": { x: 36.51, y: 59.66 },
    "A-13": { x: 35.03, y: 59.75 },
    "A-14": { x: 29.73, y: 60.65 },
    "A-15": { x: 28.26, y: 60.74 },
    "A-16": { x: 22.93, y: 61.93 },
    "A-17": { x: 21.45, y: 62.02 },
    "A-18": { x: 16.06, y: 63.51 },
    "A-19": { x: 14.48, y: 63.61 },
    "A-20": { x: 15.24, y: 72.86 },
    "A-21": { x: 16.86, y: 72.77 },
    "B-01": { x: 79.22, y: 69.72 },
    "B-02": { x: 77.88, y: 69.68 },
    "B-03": { x: 72.76, y: 68.98 },
    "B-04": { x: 71.28, y: 68.94 },
    "B-05": { x: 66.89, y: 68.64 },
    "B-06": { x: 65.42, y: 68.6 },
    "B-07": { x: 59.44, y: 68.88 },
    "B-08": { x: 58.0, y: 68.83 },
    "B-09": { x: 58.0, y: 60.48 },
    "B-10": { x: 61.36, y: 59.74 },
    "B-11": { x: 62.84, y: 59.79 },
    "B-12": { x: 68.24, y: 59.94 },
    "B-13": { x: 69.71, y: 59.99 },
    "B-14": { x: 75.0, y: 60.69 },
    "B-15": { x: 76.48, y: 60.74 },
    "B-16": { x: 81.8, y: 61.72 },
    "B-17": { x: 83.27, y: 61.77 },
    "B-18": { x: 88.66, y: 63.04 },
    "B-19": { x: 90.23, y: 63.08 },
    "B-20": { x: 89.42, y: 71.97 },
    "B-21": { x: 87.81, y: 71.92 },
    "C-01": { x: 25.0, y: 35.69 },
    "C-02": { x: 26.35, y: 35.72 },
    "C-03": { x: 31.52, y: 36.4 },
    "C-04": { x: 33.01, y: 36.43 },
    "C-05": { x: 37.43, y: 36.69 },
    "C-06": { x: 38.92, y: 36.72 },
    "C-07": { x: 44.93, y: 36.38 },
    "C-08": { x: 46.39, y: 36.41 },
    "C-09": { x: 46.47, y: 45.07 },
    "C-10": { x: 43.09, y: 45.86 },
    "C-11": { x: 41.6, y: 45.83 },
    "C-12": { x: 36.16, y: 45.73 },
    "C-13": { x: 34.68, y: 45.7 },
    "C-14": { x: 29.34, y: 45.01 },
    "C-15": { x: 27.86, y: 44.98 },
    "C-16": { x: 22.49, y: 44.01 },
    "C-17": { x: 21.0, y: 43.98 },
    "C-18": { x: 15.57, y: 42.72 },
    "C-19": { x: 13.98, y: 42.69 },
    "C-20": { x: 14.71, y: 33.47 },
    "C-21": { x: 16.33, y: 33.5 },
    "D-01": { x: 78.98, y: 32.91 },
    "D-02": { x: 77.63, y: 33.07 },
    "D-03": { x: 72.5, y: 34.25 },
    "D-04": { x: 71.02, y: 34.42 },
    "D-05": { x: 66.62, y: 35.11 },
    "D-06": { x: 65.13, y: 35.28 },
    "D-07": { x: 59.12, y: 35.51 },
    "D-08": { x: 57.67, y: 35.68 },
    "D-09": { x: 57.9, y: 44.42 },
    "D-10": { x: 61.3, y: 44.9 },
    "D-11": { x: 62.79, y: 44.73 },
    "D-12": { x: 68.21, y: 44.1 },
    "D-13": { x: 69.69, y: 43.93 },
    "D-14": { x: 74.99, y: 42.73 },
    "D-15": { x: 76.47, y: 42.55 },
    "D-16": { x: 81.79, y: 41.06 },
    "D-17": { x: 83.27, y: 40.89 },
    "D-18": { x: 88.64, y: 39.1 },
    "D-19": { x: 90.23, y: 38.91 },
    "D-20": { x: 89.16, y: 29.69 },
    "D-21": { x: 87.55, y: 29.88 },
  },
  "3-8": {
    "A-01": { x: 24.51, y: 70.19 },
    "A-02": { x: 25.88, y: 70.16 },
    "A-03": { x: 31.08, y: 69.46 },
    "A-04": { x: 32.58, y: 69.42 },
    "A-05": { x: 37.04, y: 69.13 },
    "A-06": { x: 38.54, y: 69.1 },
    "A-07": { x: 44.61, y: 69.4 },
    "A-08": { x: 46.08, y: 69.36 },
    "A-09": { x: 46.12, y: 60.81 },
    "A-10": { x: 42.7, y: 60.04 },
    "A-11": { x: 41.2, y: 60.08 },
    "A-12": { x: 35.71, y: 60.22 },
    "A-13": { x: 34.22, y: 60.26 },
    "A-14": { x: 28.84, y: 60.97 },
    "A-15": { x: 27.34, y: 61.0 },
    "A-16": { x: 21.93, y: 62.0 },
    "A-17": { x: 20.43, y: 62.03 },
    "A-18": { x: 14.96, y: 63.31 },
    "A-19": { x: 13.36, y: 63.35 },
    "A-20": { x: 14.15, y: 72.45 },
    "A-21": { x: 15.78, y: 72.41 },
    "B-01": { x: 78.8, y: 70.02 },
    "B-02": { x: 77.43, y: 69.97 },
    "B-03": { x: 72.23, y: 69.24 },
    "B-04": { x: 70.73, y: 69.19 },
    "B-05": { x: 66.27, y: 68.88 },
    "B-06": { x: 64.77, y: 68.83 },
    "B-07": { x: 58.7, y: 69.09 },
    "B-08": { x: 57.24, y: 69.04 },
    "B-09": { x: 57.22, y: 60.51 },
    "B-10": { x: 60.64, y: 59.77 },
    "B-11": { x: 62.14, y: 59.82 },
    "B-12": { x: 67.62, y: 59.99 },
    "B-13": { x: 69.12, y: 60.04 },
    "B-14": { x: 74.5, y: 60.78 },
    "B-15": { x: 75.99, y: 60.83 },
    "B-16": { x: 81.4, y: 61.86 },
    "B-17": { x: 82.9, y: 61.9 },
    "B-18": { x: 88.36, y: 63.22 },
    "B-19": { x: 89.97, y: 63.27 },
    "B-20": { x: 89.16, y: 72.34 },
    "B-21": { x: 87.52, y: 72.29 },
    "C-01": { x: 24.1, y: 35.71 },
    "C-02": { x: 25.48, y: 35.72 },
    "C-03": { x: 30.74, y: 36.32 },
    "C-04": { x: 32.26, y: 36.33 },
    "C-05": { x: 36.76, y: 36.52 },
    "C-06": { x: 38.28, y: 36.52 },
    "C-07": { x: 44.4, y: 36.06 },
    "C-08": { x: 45.88, y: 36.06 },
    "C-09": { x: 45.99, y: 44.96 },
    "C-10": { x: 42.55, y: 45.84 },
    "C-11": { x: 41.03, y: 45.83 },
    "C-12": { x: 35.49, y: 45.82 },
    "C-13": { x: 33.98, y: 45.82 },
    "C-14": { x: 28.54, y: 45.21 },
    "C-15": { x: 27.03, y: 45.21 },
    "C-16": { x: 21.56, y: 44.3 },
    "C-17": { x: 20.05, y: 44.3 },
    "C-18": { x: 14.51, y: 43.1 },
    "C-19": { x: 12.89, y: 43.1 },
    "C-20": { x: 13.62, y: 33.61 },
    "C-21": { x: 15.27, y: 33.62 },
    "D-01": { x: 78.58, y: 32.18 },
    "D-02": { x: 77.21, y: 32.33 },
    "D-03": { x: 71.98, y: 33.53 },
    "D-04": { x: 70.47, y: 33.71 },
    "D-05": { x: 65.98, y: 34.41 },
    "D-06": { x: 64.47, y: 34.58 },
    "D-07": { x: 58.35, y: 34.81 },
    "D-08": { x: 56.87, y: 34.99 },
    "D-09": { x: 57.06, y: 43.87 },
    "D-10": { x: 60.52, y: 44.36 },
    "D-11": { x: 62.03, y: 44.18 },
    "D-12": { x: 67.55, y: 43.54 },
    "D-13": { x: 69.06, y: 43.37 },
    "D-14": { x: 74.46, y: 42.15 },
    "D-15": { x: 75.97, y: 41.98 },
    "D-16": { x: 81.4, y: 40.46 },
    "D-17": { x: 82.91, y: 40.28 },
    "D-18": { x: 88.39, y: 38.46 },
    "D-19": { x: 90.0, y: 38.27 },
    "D-20": { x: 88.97, y: 28.9 },
    "D-21": { x: 87.32, y: 29.09 },
  },
};

/** ตัวอักษรอาคาร A-D จากชื่ออาคาร (APUS/BELLA/CASTRO/DIAMOND, "A", "BUILDING A") หรือจากรหัสห้อง (D209 → D) */
export function harmoniaBuildingLetter(r: any): string {
  const b = String(r?.Building || "").toUpperCase().trim();
  const byName = HARMONIA_BUILDINGS.find((x) => b.includes(x.name));
  if (byName) return byName.letter;
  const m = b.match(/(?:^|\s)([A-D])$/);
  if (m) return m[1];
  const room = String(r?.Room || "").toUpperCase().trim();
  const rm = room.match(/^([A-D])\d/);
  return rm ? rm[1] : "";
}

/** ชื่อเต็มของอาคารจากตัวอักษร */
export const harmoniaBuildingName = (letter: string): string =>
  HARMONIA_BUILDINGS.find((x) => x.letter === letter)?.name || letter;

/**
 * แยกรหัสห้อง Harmonia: "D209" → { letter: "D", floor: 2, units: ["09"] }, "A309-310" → { floor: 3, units: ["09", "10"] }
 * ถ้ารหัสไม่มีตัวอักษรอาคาร ใช้ Building/Floor ของแถวแทน
 */
export function parseHarmoniaRoom(r: any): { letter: string; floor: number; units: string[] } {
  const letter = harmoniaBuildingLetter(r);
  const room = String(r?.Room || "").toUpperCase().trim();
  const parts = room.replace(/^[A-D]/, "").split(/[-/]/).map((p) => p.replace(/[^0-9]/g, "")).filter(Boolean);
  const first = parts[0] || "";
  let floor = first.length >= 3 ? parseInt(first.slice(0, -2), 10) : parseInt(String(r?.Floor || "").replace(/[^0-9]/g, ""), 10);
  if (isNaN(floor)) floor = 0;
  const units = parts.map((p) => p.slice(-2).padStart(2, "0"));
  return { letter, floor, units: units.length ? units : [] };
}

export const harmoniaFloor = (r: any): number => parseHarmoniaRoom(r).floor;

export function getHarmoniaPlanKey(floor: number): string | null {
  const p = HARMONIA_PLANS.find((x) => floor >= x.from && floor <= x.to);
  return p ? p.key : null;
}

export function getHarmoniaPlanUrl(floor: number): string | undefined {
  const key = getHarmoniaPlanKey(floor);
  return key ? `${HARMONIA_PLAN_BASE}/F${key}.jpg` : undefined;
}

/** พิกัดจุดห้องของชั้นนั้น ใช้รหัสห้องเต็ม (เช่น "D209") เป็น key ให้ FloorPlan; ห้องรวม (A309-310) วางกึ่งกลางระหว่างสองยูนิต */
export function getHarmoniaFloorMap(floor: number, rooms: any[]): RoomMap {
  const key = getHarmoniaPlanKey(floor);
  const map = key ? HARMONIA_MAP[key] || {} : {};
  const out: RoomMap = {};
  for (const r of rooms) {
    const { letter, units } = parseHarmoniaRoom(r);
    if (!letter) continue;
    const pts = units.map((u) => map[`${letter}-${u}`]).filter(Boolean);
    if (!pts.length) continue;
    const x = Math.round((pts.reduce((s, p) => s + p.x, 0) / pts.length) * 100) / 100;
    const y = Math.round((pts.reduce((s, p) => s + p.y, 0) / pts.length) * 100) / 100;
    // ห้องอยู่เป็นคู่ติดกัน (01|02, 03|04 …) → สลับป้ายชื่อขึ้น/ลงตามเลขคู่/คี่ ไม่ให้ป้ายซ้อนกัน; ห้องรวมวางป้ายไว้ด้านล่าง
    const even = units.length === 1 && parseInt(units[0], 10) % 2 === 0;
    out[String(r.Room)] = { x, y, lx: x, ly: Math.round((even ? y - 5.5 : y + 5) * 100) / 100 };
  }
  return out;
}

/** ประเภทห้องตามเลขห้อง (จากผังยูนิตของโครงการ): 01/05/06 = Studio, 10-19 = One Large Bedroom, อื่นๆ = One Bedroom; ห้องรวม 2 ยูนิต = Two Bedrooms */
function unitTypeByNumber(units: string[]): "studio" | "one" | "large" | "two" {
  if (units.length >= 2) return "two";
  const n = parseInt(units[0] || "", 10);
  if ([1, 5, 6].includes(n)) return "studio";
  if (n >= 10 && n <= 19) return "large";
  return "one";
}

/**
 * รูปแปลนยูนิตของห้อง Harmonia (public/HARMONIA/*.jpg)
 * ใช้ข้อความในช่อง Type ก่อน (Studio / One Bedroom / One Large Bedroom / Two Bedrooms / Corner) ถ้าว่างใช้เลขห้อง
 * ห้องมุม (Corner) มีแบบ B และ D ตามอาคาร; อาคาร A/C ไม่มีแบบมุมจึงใช้แบบปกติ
 */
export function getHarmoniaRoomTypeImage(r: any): string | undefined {
  const { letter, units } = parseHarmoniaRoom(r);
  const t = String(r?.Type || "").toUpperCase().replace(/\s+/g, "");
  const corner = /CORNER|มุม/.test(t) ? (letter === "B" || letter === "D" ? letter : "") : "";
  let kind: "studio" | "one" | "large" | "two" | "" = "";
  if (t) {
    if (/STUDIO|^STD|สตูดิโอ/.test(t)) kind = "studio";
    else if (/2BED|2BR|TWOBED|2ห้องนอน|^2(B|BD|RM)/.test(t)) kind = "two";
    else if (/LARGE|1BEDPLUS|ONELARGE/.test(t)) kind = "large";
    else if (/1BED|1BR|ONEBED|1B|1ห้องนอน|^1(BD|RM)/.test(t)) kind = "one";
  }
  if (!kind) {
    if (!units.length && !t) return undefined;
    kind = unitTypeByNumber(units);
  }
  if (kind === "studio") return `${HARMONIA_PLAN_BASE}/Studio.jpg`;
  if (kind === "two") return `${HARMONIA_PLAN_BASE}/TwoBedrooms${corner ? `Corner${corner}` : ""}.jpg`;
  if (kind === "large") return `${HARMONIA_PLAN_BASE}/OneLargeBedroom${corner ? `Corner${corner}` : ""}.jpg`;
  return `${HARMONIA_PLAN_BASE}/OneBedroom.jpg`;
}

export const isHarmoniaRoom = (r: any): boolean => {
  const p = String(r?.Project || "").toUpperCase();
  const b = String(r?.Building || "").toUpperCase();
  return p.includes("HARMONIA") || b.includes("HARMONIA") || HARMONIA_BUILDINGS.some((x) => b.includes(x.name));
};
