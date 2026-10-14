import { APP_CACHE_BUSTER } from './cacheBuster';

/**
 * แปลนของโครงการ LOVEIT — รวมชื่อไฟล์ไว้ที่เดียว
 *
 * เดิมตรรกะเลือกไฟล์ถูกเขียนซ้ำ 5 ที่ (`lib/utils.ts`, `App.tsx` 3 บล็อก, `MapEditor.tsx`,
 * `MatrixView.tsx`, `MatrixReport.tsx`) เปลี่ยนรูปทีต้องไล่แก้ให้ครบทุกที่ ไม่งั้นบางหน้าจอค้างรูปเก่า
 *
 * **แต่ละตึกชั้นมีแปลนสองชนิด ไม่ใช่สองชั้น** (ตรวจจากรูปจริงในรีโปแล้ว)
 *
 *   1. **ผังชั้น** — มองทั้งชั้นจากด้านบน มีป้ายชนิดห้องกำกับแต่ละยูนิต
 *      ไฟล์: `PA*.jpg` (ตึก A) · `BP1/BP2/BP38.jpg` (ตึก B) · `CP1.jpg` (ตึก C) · `DP1.jpg` (ตึก D)
 *
 *   2. **แบบห้องแต่ละไทป์** — หัวกระดาษเขียน "ROOM LAYOUT PLAN" โชว์ TYPE 001, 002, …
 *      พร้อมขนาดและจำนวนห้องนอน เป็นของทั้งตึก ไม่แยกตามชั้น (ยกเว้นตึก A ที่แยกไฟล์ตามชั้น)
 *      ไฟล์: `BUL-A/AF<ชั้น>-1.jpg` (ตึก A) · `BP3.jpg` · `CP3.jpg` · `DP3.jpg`
 *
 * ชื่อไฟล์ชวนเข้าใจผิด: `CP1` ไม่ได้แปลว่า "ชั้น 1" และ `CP3` ไม่ได้แปลว่า "ชั้น 3"
 * ทั้งสองไฟล์เป็นของตึก C ทุกชั้น แค่คนละชนิดของแบบ
 *
 * ไฟล์ที่เนื้อหาซ้ำกันเป๊ะ (md5 ตรงกัน) — ตั้งใจชี้ไปตัวเดียวเพื่อไม่ให้ต้องอัปทับสองรอบ
 *   `CP1.jpg` = `CP1-1.jpg` · `CP3.jpg` = `CP2.jpg` · `BP38.jpg` = `PB38.jpg` · `BP2.jpg` = `PB2.jpg`
 * ส่วน `PB1.jpg` `PB2.jpg` `CP2.jpg` ไม่มีโค้ดไหนอ้างถึงแล้ว
 */
export type LoveitBuilding = 'A' | 'B' | 'C' | 'D';

/**
 * ตัวอักษรตึกของ LOVEIT จากค่าที่หน้าเว็บส่งมา ("BUILDING A", "a", "A") — ไม่ใช่ A–D คืน null
 *
 * ต้องตัดคำว่า BUILDING ทิ้งก่อนเสมอ ไม่งั้น `"BUILDING C"` จะได้ **B** จากตัว B ในคำว่า BUILDING
 * ซึ่งเป็นบั๊กที่ฝังอยู่ในโค้ดเดิมของ App.tsx และ MapEditor.tsx (`match(/[A-D]/i)` ตรงๆ)
 * ฐานข้อมูลเก็บชื่อตึกเป็น "Building A" ตามที่ตั้งใน Project Management จึงเจอเคสนี้จริง
 */
export function loveitBuilding(raw: unknown): LoveitBuilding | null {
  const s = String(raw ?? '').toUpperCase().replace(/\bBUILDINGS?\b/g, ' ');
  const m = s.match(/[A-D]/);
  return m ? (m[0] as LoveitBuilding) : null;
}

const withVersion = (path: string) => `${path}?v=${APP_CACHE_BUSTER}`;

/**
 * แปลนที่ผู้ดูแลระบบอัปโหลดเองในหน้า Project Management — ถ้ามีจะชนะไฟล์ใน public/
 *
 * เก็บเป็น module state ไม่ใช่ React state เพราะ `getFloorPlanUrl()` ถูกเรียกจากหลายคอมโพเนนต์
 * ที่ไม่ได้รับ props สายนี้ (RoomDetailsModal, MatrixView, …) การส่งผ่าน context จะต้องแก้หลายไฟล์
 * ตัว App เป็นคนโหลดแล้วเรียก setUploadedLoveitPlans() พร้อมดันตัวนับให้ re-render
 *
 * คีย์: "<ตัวอักษรตึก>::<เลขชั้น>" เช่น "A::3"
 */
let uploadedPlans = new Map<string, string>();

/**
 * แบบห้องแต่ละไทป์ที่อัปโหลดเอง **รายชั้น** — เก็บใน `Floor.layoutUrl`
 *
 * ทุกตึกแต่ละชั้นใช้คนละแผ่น (ยืนยันจากผู้ดูแลระบบ) จึงเก็บรายชั้นเป็นหลัก
 * คีย์: "<ตัวอักษรตึก>::<เลขชั้น>" เช่น "C::3"
 */
let uploadedLayouts = new Map<string, string>();

/**
 * แบบห้องแต่ละไทป์ที่อัปไว้ **รายตึก** — เก็บใน `Building.planUrl` (ของเดิมก่อนแยกรายชั้น)
 *
 * ยังอ่านอยู่เพื่อไม่ให้รูปที่อัปไว้แล้วหายไป และใช้เป็นค่าตั้งต้นของชั้นที่ยังไม่ได้อัปแยก
 * คีย์: ตัวอักษรตึก เช่น "C"
 */
let uploadedBuildingLayouts = new Map<string, string>();

/** คีย์ของแปลนที่อัปโหลดเอง */
const planKey = (building: LoveitBuilding, floor: number) => `${building}::${floor}`;

/**
 * ทำดัชนีแปลนที่อัปโหลดจากผลของ GET /api/floor-plans
 * ข้ามแปลนที่ไม่ได้ผูกกับชั้น และตึกที่ไม่ใช่ A–D ของ LOVEIT
 */
export interface UploadedLoveitPlans {
  /** ผังชั้น — คีย์ "<ตึก>::<ชั้น>" */
  floors: Map<string, string>;
  /** แบบห้องแต่ละไทป์ รายชั้น — คีย์ "<ตึก>::<ชั้น>" */
  layouts: Map<string, string>;
  /** แบบห้องแต่ละไทป์ รายตึก (ของเดิม) — คีย์ "<ตึก>" */
  buildingLayouts: Map<string, string>;
}

export function indexUploadedPlans(data: {
  buildings?: { id: string; name: string; planUrl?: string; floors?: { id: string; label: string; layoutUrl?: string }[] }[];
  plans?: { floorId: string | null; fileUrl: string }[];
} | null | undefined): UploadedLoveitPlans {
  const floors = new Map<string, string>();
  const layouts = new Map<string, string>();
  const buildingLayouts = new Map<string, string>();
  const floorInfo = new Map<string, { building: LoveitBuilding; floor: number }>();

  for (const b of data?.buildings ?? []) {
    const letter = loveitBuilding(b.name);
    if (!letter) continue;
    if (b.planUrl) buildingLayouts.set(letter, b.planUrl);
    for (const f of b.floors ?? []) {
      const n = parseInt(String(f.label), 10);
      if (isNaN(n)) continue;
      floorInfo.set(f.id, { building: letter, floor: n });
      if (f.layoutUrl) layouts.set(planKey(letter, n), f.layoutUrl);
    }
  }
  for (const p of data?.plans ?? []) {
    if (!p.floorId || !p.fileUrl) continue;
    const info = floorInfo.get(p.floorId);
    if (info) floors.set(planKey(info.building, info.floor), p.fileUrl);
  }
  return { floors, layouts, buildingLayouts };
}

/** App เรียกหลังโหลดแปลนสาธารณะเสร็จ */
export function setUploadedLoveitPlans(index: UploadedLoveitPlans): void {
  uploadedPlans = index.floors;
  uploadedLayouts = index.layouts;
  uploadedBuildingLayouts = index.buildingLayouts;
}

/** คืนค่าเป็นค่าว่าง — ใช้ในเทสเพื่อไม่ให้ state ค้างข้ามเคส */
export function clearUploadedLoveitPlans(): void {
  uploadedPlans = new Map();
  uploadedLayouts = new Map();
  uploadedBuildingLayouts = new Map();
}

/**
 * ผังชั้น — มองทั้งชั้นจากด้านบน
 * ตึก C และ D ใช้ไฟล์เดียวทุกชั้น (มีแบบเดียวในรีโป) ส่วน A กับ B แยกชั้น 1 / 2 / 3–8
 */
export function loveitFloorPlan(building: unknown, floor: unknown): string | undefined {
  const b = loveitBuilding(building);
  if (!b) return undefined;
  const f = parseInt(String(floor), 10);

  // แปลนที่อัปโหลดเองชนะเสมอ — เปลี่ยนรูปได้จากหน้าเว็บโดยไม่ต้อง deploy
  // ไม่ต่อ ?v= ให้ เพราะเป็น URL ของ Cloud Storage ที่ชื่อไฟล์เป็น hash ของเนื้อหาอยู่แล้ว
  // (และถ้าเป็น data URI การต่อ ?v= จะทำให้ base64 เสีย รูปไม่ขึ้น)
  const uploaded = uploadedPlans.get(planKey(b, f));
  if (uploaded) return uploaded;

  if (b === 'A') {
    if (f === 1) return withVersion('/PA1.jpg');
    if (f === 2) return withVersion('/PA2.jpg');
    if (f >= 3 && f <= 8) return withVersion('/PA38.jpg');
    return undefined;
  }
  if (b === 'B') {
    if (f === 1) return withVersion('/BP1.jpg');
    if (f === 2) return withVersion('/BP2.jpg');
    if (f >= 3 && f <= 8) return withVersion('/BP38.jpg');
    return undefined;
  }
  if (b === 'C') return withVersion('/CP1.jpg');
  return withVersion('/DP1.jpg');
}

/**
 * แบบห้องแต่ละไทป์ ("ROOM LAYOUT PLAN") — หัวข้อ Layout Reference ในหน้าเว็บ
 *
 * ลำดับที่ใช้: อัปไว้ที่ชั้นนั้น → อัปไว้ที่ตึก (ของเดิม) → ไฟล์ใน public/
 * ทุกตึกแต่ละชั้นใช้คนละแผ่น จึงอัปแยกรายชั้นได้ ส่วนของรายตึกยังอ่านอยู่เพื่อไม่ให้รูปที่อัปไว้แล้วหาย
 *
 * หมายเหตุ: โฟลเดอร์ `public/BUL-A/` มีแค่ `AF1-1.jpg` ชั้น 2–8 ของตึก A จึงยังโหลดรูปไม่ขึ้น
 * ถ้าไม่อัปแยกรายชั้นเอง ต้องอัปไฟล์ `AF2-1.jpg` … `AF8-1.jpg` เพิ่มใน public/
 */
export function loveitRoomLayoutPlan(building: unknown, floor: unknown): string | undefined {
  const b = loveitBuilding(building);
  if (!b) return undefined;
  const f = parseInt(String(floor), 10);

  // แบบห้องที่อัปโหลดเองชนะไฟล์ใน public/ — ของชั้นนั้นมาก่อนของทั้งตึก
  const uploaded = uploadedLayouts.get(planKey(b, f)) ?? uploadedBuildingLayouts.get(b);
  if (uploaded) return uploaded;

  if (b === 'A') return withVersion(`/BUL-A/AF${f === 1 || isNaN(f) ? '1-1' : `${f}-1`}.jpg`);
  if (b === 'B') return withVersion('/BP3.jpg');
  if (b === 'C') return withVersion('/CP3.jpg');
  return withVersion('/DP3.jpg');
}

/**
 * แปลนที่อัปโหลดเองของตึกนี้ ชั้นที่เลขน้อยที่สุด — ใช้เป็นตัวแทนตึกเมื่อหาชั้นที่ต้องการไม่เจอ
 *
 * ตึก C และ D มีแปลนไฟล์เดียวใช้ทุกชั้นมาแต่เดิม คนอัปจึงมักอัปไว้ชั้นเดียว
 * ถ้าไปหาเฉพาะชั้น 3 ตรงๆ จะไม่เจอแล้วกลับไปใช้ไฟล์เก่าใน public/ ทั้งที่อัปรูปใหม่ไว้แล้ว
 */
function lowestUploadedFloorPlan(b: LoveitBuilding): string | undefined {
  let best: { floor: number; url: string } | undefined;
  for (const [key, url] of uploadedPlans) {
    const [letter, floor] = key.split('::');
    if (letter !== b) continue;
    const n = parseInt(floor, 10);
    if (isNaN(n)) continue;
    if (!best || n < best.floor) best = { floor: n, url };
  }
  return best?.url;
}

/**
 * รูปที่หน้า Matrix / Report ใช้ — **ผังชั้นของทุกตึก**
 *
 * เดิมตึก A กับ B โชว์ผังชั้น แต่ตึก C กับ D โชว์แบบห้องแต่ละไทป์ (`CP3`/`DP3`)
 * คือคนละชนิดของแบบในช่องเดียวกัน ทำให้พออัปผังชั้นใหม่ของตึก C/D แล้วรูปไม่เปลี่ยน
 * ตอนนี้ใช้ผังชั้นเหมือนกันหมดทั้งสี่ตึกตามที่ผู้ดูแลระบบสั่ง
 *
 * ยึดชั้น 3 เป็นชั้นมาตรฐาน (ชั้น 1–2 มีล็อบบี้/ร้านค้า ไม่แทนทั้งตึก)
 * ถ้าไม่มีใครอัปชั้น 3 ไว้ ใช้ชั้นที่เลขน้อยที่สุดที่อัปไว้แทน แล้วค่อยตกไปที่ไฟล์ใน public/
 */
export function loveitMatrixPlan(building: unknown): string | undefined {
  const b = loveitBuilding(building);
  if (!b) return undefined;
  const uploaded = uploadedPlans.get(planKey(b, 3)) ?? lowestUploadedFloorPlan(b);
  if (uploaded) return uploaded;
  // ตึก C/D มีผังชั้นไฟล์เดียวใช้ทุกชั้น ส่วน A/B ชั้น 3 คือชั้น 3–8
  return loveitFloorPlan(b, 3);
}
