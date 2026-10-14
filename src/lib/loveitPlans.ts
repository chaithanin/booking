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

/** คีย์ของแปลนที่อัปโหลดเอง */
const planKey = (building: LoveitBuilding, floor: number) => `${building}::${floor}`;

/**
 * ทำดัชนีแปลนที่อัปโหลดจากผลของ GET /api/floor-plans
 * ข้ามแปลนที่ไม่ได้ผูกกับชั้น และตึกที่ไม่ใช่ A–D ของ LOVEIT
 */
export function indexUploadedPlans(data: {
  buildings?: { id: string; name: string; floors?: { id: string; label: string }[] }[];
  plans?: { floorId: string | null; fileUrl: string }[];
} | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const floorInfo = new Map<string, { building: LoveitBuilding; floor: number }>();
  for (const b of data?.buildings ?? []) {
    const letter = loveitBuilding(b.name);
    if (!letter) continue;
    for (const f of b.floors ?? []) {
      const n = parseInt(String(f.label), 10);
      if (!isNaN(n)) floorInfo.set(f.id, { building: letter, floor: n });
    }
  }
  for (const p of data?.plans ?? []) {
    if (!p.floorId || !p.fileUrl) continue;
    const info = floorInfo.get(p.floorId);
    if (info) out.set(planKey(info.building, info.floor), p.fileUrl);
  }
  return out;
}

/** App เรียกหลังโหลดแปลนสาธารณะเสร็จ */
export function setUploadedLoveitPlans(index: Map<string, string>): void {
  uploadedPlans = index;
}

/** คืนค่าเป็นค่าว่าง — ใช้ในเทสเพื่อไม่ให้ state ค้างข้ามเคส */
export function clearUploadedLoveitPlans(): void {
  uploadedPlans = new Map();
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
 * ตึก B/C/D มีไฟล์เดียวทั้งตึก ส่วนตึก A แยกตามชั้น
 *
 * หมายเหตุ: โฟลเดอร์ `public/BUL-A/` มีแค่ `AF1-1.jpg` ชั้น 2–8 ของตึก A จึงยังโหลดรูปไม่ขึ้น
 * ต้องอัปไฟล์ `AF2-1.jpg` … `AF8-1.jpg` เพิ่ม
 */
export function loveitRoomLayoutPlan(building: unknown, floor: unknown): string | undefined {
  const b = loveitBuilding(building);
  if (!b) return undefined;
  const f = parseInt(String(floor), 10);

  if (b === 'A') return withVersion(`/BUL-A/AF${f === 1 || isNaN(f) ? '1-1' : `${f}-1`}.jpg`);
  if (b === 'B') return withVersion('/BP3.jpg');
  if (b === 'C') return withVersion('/CP3.jpg');
  return withVersion('/DP3.jpg');
}

/**
 * รูปที่หน้า Matrix / Report ใช้ — **ยังไม่สม่ำเสมอ ตั้งใจคงพฤติกรรมเดิมไว้ก่อน**
 *
 * ตึก A โชว์**ผังชั้น** (`PA38.jpg`) แต่ตึก C และ D โชว์**แบบห้องแต่ละไทป์** (`CP3`/`DP3`)
 * คือคนละชนิดของแบบในช่องเดียวกัน ซึ่งน่าจะไม่ได้ตั้งใจ
 *
 * ยังไม่แก้ในรอบนี้เพราะเป็นการเปลี่ยนสิ่งที่ผู้ใช้เห็นในรายงาน ต้องให้ผู้ดูแลระบบตัดสินก่อน
 * ว่าช่องนี้ควรเป็นผังชั้นหรือแบบห้อง — เปลี่ยนได้ที่ฟังก์ชันเดียวนี้เมื่อตัดสินใจแล้ว
 * (ตึก A ใช้แบบห้องไม่ได้ทันที เพราะไฟล์ `BUL-A/AF2-1.jpg` ขึ้นไปยังไม่มี)
 */
export function loveitMatrixPlan(building: unknown): string | undefined {
  const b = loveitBuilding(building);
  if (!b) return undefined;
  if (b === 'A') return loveitFloorPlan('A', 3);
  if (b === 'B') return loveitFloorPlan('B', 3);
  return loveitRoomLayoutPlan(b, 0);
}
