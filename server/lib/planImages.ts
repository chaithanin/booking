import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/**
 * รายการรูปแปลน/แบบห้องที่ติดมากับเว็บ — ใช้ให้หน้า Room Management เลือกรูป Room Type เองได้
 *
 * ไฟล์พวกนี้อยู่ใน public/ ซึ่ง Vite คัดลอกไป dist/ ตอน build แล้วเสิร์ฟเป็น static
 * จึงอ่านจากดิสก์ตอนรันไทม์ ทำให้เพิ่มรูปใหม่แค่วางไฟล์ลง public/ แล้ว deploy ไม่ต้องแก้โค้ด
 *
 * อ่านได้เฉพาะโฟลเดอร์ใน ALLOWED_DIRS เท่านั้น ไม่รับ path จากผู้เรียก
 * (ไม่มีทางให้ client ชี้ไปอ่านโฟลเดอร์อื่นของเซิร์ฟเวอร์)
 */
export const ALLOWED_DIRS = ["T", "OLYMPUS", "MARINA", "HARMONIA", "LUMINA", "BUL-A"] as const;

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
/** ลงลึกได้ 1 ชั้น (public/T/BUL-D/…) ลึกกว่านั้นไม่มีใช้ และกันไม่ให้ไล่ทั้งดิสก์ */
const MAX_DEPTH = 2;

export interface PlanImageGroup {
  /** ชื่อกลุ่มที่เอาไปโชว์ เช่น "T" หรือ "T/BUL-D" */
  group: string;
  /** URL ที่หน้าเว็บใช้ได้ตรง ๆ เช่น "/T/TA001.jpg" */
  images: string[];
}

/** โฟลเดอร์ที่ไฟล์ static อยู่จริง — prod คือ dist (ผ่าน Vite แล้ว) dev คือ public */
export function staticRoot(cwd = process.cwd()): string | null {
  for (const dir of ["dist", "public"]) {
    const p = path.join(cwd, dir);
    if (existsSync(p) && statSync(p).isDirectory()) return p;
  }
  return null;
}

function walk(root: string, rel: string, depth: number, out: Map<string, string[]>): void {
  const abs = path.join(root, rel);
  let entries: string[];
  try {
    entries = readdirSync(abs);
  } catch {
    return; // โฟลเดอร์ไม่มีก็ข้าม ไม่ใช่ error
  }
  const files: string[] = [];
  for (const name of entries.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const full = path.join(abs, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (depth < MAX_DEPTH) walk(root, path.join(rel, name), depth + 1, out);
      continue;
    }
    if (IMAGE_EXT.has(path.extname(name).toLowerCase())) files.push(`/${path.join(rel, name).split(path.sep).join("/")}`);
  }
  if (files.length) out.set(rel.split(path.sep).join("/"), files);
}

/** อ่านรายการรูปจากดิสก์ (ไม่ cache) — ใช้ในเทส */
export function readPlanImages(cwd = process.cwd()): PlanImageGroup[] {
  const root = staticRoot(cwd);
  if (!root) return [];
  const out = new Map<string, string[]>();
  for (const dir of ALLOWED_DIRS) walk(root, dir, 1, out);
  return [...out.entries()].map(([group, images]) => ({ group, images }));
}

let cache: PlanImageGroup[] | null = null;

/**
 * รายการรูปแปลนที่ติดมากับ container — จำผลไว้ เพราะไฟล์ไม่เปลี่ยนระหว่างที่ instance ยังอยู่
 * (จะเปลี่ยนก็ต่อเมื่อ deploy ใหม่ ซึ่งได้ instance ใหม่พร้อม cache ใหม่)
 */
export function planImages(): PlanImageGroup[] {
  if (cache === null) cache = readPlanImages();
  return cache;
}

/** ล้าง cache — ใช้ในเทส */
export function resetPlanImagesCache(): void {
  cache = null;
}
