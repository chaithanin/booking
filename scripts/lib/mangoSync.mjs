/**
 * วางแผนการซิงก์ห้องจาก Mango → Booking (ฟังก์ชันบริสุทธิ์ ไม่ยิง network — เขียนเทสได้)
 *
 * กติกาที่ตกลงไว้: **Mango เป็นต้นทางความจริง (Mango ชนะเสมอ)**
 *   - อัปเดตเฉพาะฟิลด์ที่เลือกผ่าน FIELDS (ค่าเริ่มต้นของตัวซิงก์คือ สถานะ เท่านั้น)
 *     ไม่แตะข้อมูลลูกค้า เบอร์โทร เอเจนซี่ โควตา วิว รูป เลยไม่ว่าตั้ง FIELDS อย่างไร
 *   - ห้องที่ Mango มีแต่ Booking ไม่มี → รายงานอย่างเดียว ไม่สร้างใหม่ (ใช้โหมด import "update")
 *   - ห้องที่ Booking กำลังจองอยู่แล้ว Mango บอกต่าง → ยังอัปเดตตาม Mango แต่บันทึกไว้ในรายงานทุกครั้ง
 */

/** สถานะที่ถือว่า "มีการจองอยู่" ใน Booking (ถูกทับแล้วต้องรายงาน) */
export const ACTIVE_STATUSES = ["Pending", "Waiting Payment", "Reserved", "Booked"];

/**
 * คำที่บอกว่าห้องถูกปิด ไม่ใช่ยูนิตที่ขายอยู่
 * ครอบคลุมการสะกดผิดที่มีในข้อมูลจริง ("907 NO ACTICE", "1503 NO ACTVE")
 *
 * **ต้องอยู่ต้นแท็ก** หมายเหตุของห้องคั่นแท็กด้วย "|" และส่วนใหญ่เป็นเงื่อนไขการขาย
 * ที่ผู้ใช้พิมพ์เอง ถ้าจับคำที่ไหนก็ได้ในข้อความจะพังทันที — OLYMPUS มี 38 ห้องที่เขียนว่า
 * "Free 1 year Maintenance fee" ซึ่งเคยถูกตีว่าเป็นห้องปิดทั้งหมด (พบ 2 พ.ย. 2026)
 *
 * ที่ผ่าน: "NO ACTIVE" · "BLOCKED - under renovation" · "ห้องมุม | NO ACTIVE"
 * ที่ไม่ผ่าน: "Free 1 year Maintenance fee" · "NO ACTION REQUIRED"
 */
const INACTIVE_MARK = /^(?:(?:NO\s*ACT(?:IVE|ICE|VE)?|NOT\s*ACTIVE|IN\s*ACTIVE|BLOCKED)\b|MAINTENANCE(?:$|\s*[-–—:;,.()/]))/i;

/** หมายเหตุหนึ่งช่อง → แท็กที่คั่นด้วย "|" ตัดช่องว่างหัวท้าย */
const noteTags = (note) => String(note ?? "").split("|").map((t) => t.trim()).filter(Boolean);

/**
 * ห้องฝั่ง Booking ที่ถูกปิดไว้ — ดูทั้งหมายเหตุและรหัสห้อง
 *
 * ที่มา (2 พ.ย. 2026): Marina มีห้องที่ถูกกลืนไปกับห้องรวมแล้ว 22 ห้อง ปิดไว้ด้วยหมายเหตุ
 * NO ACTIVE และ 7 ห้องในนั้นคนเคยทำเครื่องหมายไว้ในรหัสห้องเองด้วย ("907 NO ACTICE")
 * ฝั่ง Mango ยังมีแถวของห้องพวกนี้อยู่ และบางแถวบอกว่า "ว่าง" (เพราะยอดขายไปอยู่ที่ห้องรวม)
 * ถ้าปล่อยให้ซิงก์ทับ ห้องที่ขายรวมไปแล้วจะกลับมากดจองได้ = ขายซ้ำ
 *
 * dry run จริงจับได้ว่า "907 NO ACTICE" จะถูกเปลี่ยนจาก Booked เป็น Available
 * จึงกันไว้ที่ planRoomSync() ไม่ใช่ไล่ใส่รายชื่อห้องในแต่ละรอบ
 *
 * จะเปิดห้องกลับมาขาย ให้ลบคำว่า NO ACTIVE ออกจากหมายเหตุก่อน (ตั้งใจให้ต้องทำด้วยมือ)
 */
export const isInactiveRoom = (room) =>
  noteTags(room?.Note).some((t) => INACTIVE_MARK.test(t)) || /[\s\-–—(]+(?:NO|NOT|IN)\s*ACT/i.test(String(room?.Room ?? ""));

/** ฟิลด์ที่ซิงก์ได้ (เลือกผ่าน env FIELDS) */
export const SYNCABLE_FIELDS = ["price", "status", "layout", "size"];

/**
 * ราคาจาก Mango → ราคาแยกโควตาของ Booking (TC / FQ / TQ) — โหมดนี้คุมว่าจะเขียนคอลัมน์ไหน
 *
 *   quota (ค่าเริ่มต้น ตั้งแต่ 17 พ.ย. 2026) ใช้สองคอลัมน์ของ Mango ตามความหมายจริง
 *         ที่ผู้ดูแลระบบยืนยัน:  asking_price2 → TC และ TQ  ·  asking_price → FQ
 *         ห้องที่ Mango ไม่มี asking_price2 จะไม่แตะ TC/TQ (ไม่เดา) และรายงานไว้
 *
 * สามโหมดเดิมมาจากความเข้าใจว่า Mango มีราคาเดียว (asking_price) แล้วเอาไปลง TC
 * ซึ่งผิดความหมาย (asking_price คือราคาโควตาต่างชาติ) เก็บไว้เผื่อโครงการที่ไม่มี asking_price2
 *   ratio เอา asking_price ลง TC แล้วคงสัดส่วนเดิมของ FQ/TQ
 *   tc    เอา asking_price ลงราคาหลักและ TC ไม่แตะ FQ/TQ
 *   all   เอา asking_price ลงทุกโควตา
 */
export const PRICE_MODES = ["quota", "ratio", "tc", "all"];
export const DEFAULT_PRICE_MODE = "quota";

/**
 * ห้องไหนบ้างที่รับราคาจาก Mango
 *   available (ค่าเริ่มต้น ตามที่ผู้ดูแลระบบสั่ง 17 พ.ย. 2026) เฉพาะห้องที่ยังว่าง (สถานะ Available)
 *   all       ทุกห้อง รวมห้องที่ขาย/จองแล้ว
 *
 * ที่มา: เทียบราคา LOVEIT พบ TC ต่างจาก Mango 188 ห้อง ในนั้น 187 ห้องขายหรือจองไปแล้ว
 * (Booked 133 · Reserved 54) ราคาบนเว็บของห้องกลุ่มนี้สูงกว่า asking_price2 ของ Mango 10–15%
 * ถ้าเขียนทับจะลดราคาของห้องที่ปิดการขายไปแล้วทั้งกลุ่ม ทั้งที่ราคาตั้งขายไม่มีผลกับลูกค้าใหม่
 * และตัวเลขฝั่ง Mango ของบางห้องยังผิด (A819-820 ราคาไทยเป็นราคาห้องเดี่ยว) — จึงให้คงราคาเดิมไว้
 *
 * "ว่าง" ดูจากสถานะ *หลัง* ซิงก์รอบนี้: ห้องที่ Mango เพิ่งปล่อยกลับมาว่างในรอบเดียวกันได้ราคาใหม่ด้วย
 * ห้องที่เพิ่งกลายเป็นจอง/ขายในรอบนี้ไม่ได้
 */
export const PRICE_SCOPES = ["available", "all"];
export const DEFAULT_PRICE_SCOPE = "available";

/**
 * สถานะจาก mapeditor/mapdata → สถานะของ Booking
 * ใส่เฉพาะค่าที่ยืนยันแล้วเท่านั้น ค่าที่ไม่รู้จักจะถูกรายงานและ **ไม่แตะสถานะห้องนั้น**
 * ดีกว่าเดาแล้วเปลี่ยนห้องที่ขายแล้วให้กลายเป็นว่าง
 *
 * รหัสในคอลัมน์ unitstatus ยืนยันกับ LOVEIT (โครงการ 2026001) แล้ว จำนวนตรงกับหน้าจอ Mango ทุกช่อง
 *   0 ว่าง · H Holding · B ใบจอง · C สัญญา · D ดาวน์ (ยืนยันครั้งแรก 530/47/29/17/100 รวม 723)
 *   เพิ่มจากโครงการอื่น: T โอน (776 ห้อง ส่วนใหญ่ที่ Olympus) · P จองล่วงหน้า (15 ห้อง)
 *
 * **กติกาเดิม (6 ต.ค. 2026): ว่างเท่านั้นคือว่าง ที่เหลือขึ้น "ขายแล้ว" ทั้งหมด**
 *   ตั้งไว้แบบนั้นเพื่อไม่ให้ห้องที่มีคนถืออยู่แล้วดูเหมือนยังขายได้
 *
 * **กติกาปัจจุบัน (2 พ.ย. 2026): แยก "จอง" ออกจาก "ขายแล้ว"**
 *   ยังขายได้   0 ว่าง                                   → Available
 *   จองไว้      H Holding · B ใบจอง · P จองล่วงหน้า        → Reserved
 *   ขายแล้ว     C สัญญา · D ดาวน์ · T โอน                  → Booked
 *   ยกเลิก                                               → Available (ห้องกลับมาว่างจริง)
 *
 *   เหตุที่แยก: การยุบทุกอย่างเป็น Booked ทำให้ห้องที่เพิ่งออกใบจองกับห้องที่โอนกรรมสิทธิ์
 *   ไปแล้วหน้าตาเหมือนกันเป๊ะ มองจากหน้าจอไม่ออกว่าอันไหนยังพลิกกลับมาขายได้
 *   และเวลาเทียบกับ Mango ห้องกลุ่มนี้ขึ้นว่า "ไม่ตรงกัน" ทุกรอบทั้งที่ข้อมูลตรงกันดี
 *
 *   **ความปลอดภัยไม่ได้ลดลง**: Reserved อยู่ใน ACTIVE_STATUSES เหมือน Booked และหน้าจอง
 *   ให้กดเลือกได้เฉพาะ Available กับ Waiting Payment เท่านั้น ห้อง Reserved จึงยังกดจองไม่ได้
 *   ต่างกันแค่สีและคำที่แสดง (Reserved ส้ม · Booked แดง "SOLD")
 *
 * สถานะ Waiting Payment ยังมาจากการตั้งเองในหน้า Room Manager ไม่ได้มาจากการซิงก์
 *
 * หมายเหตุ: `status=A` ที่เห็นใน URL ของหน้าเว็บเป็นค่ากรอง ไม่ใช่รหัสสถานะ จึงไม่ได้ใส่ไว้
 */
export const MANGO_MAP_STATUS = {
  // รหัสใน unitstatus ของ mapeditor/mapdata — ยืนยันกับ LOVEIT แล้วตรงทุกจำนวน
  0: "Available",  // ว่าง — มีแค่ค่านี้ที่ถือว่ายังขายได้
  H: "Reserved",   // Holding ("ฟรีโฮล") — มีคนถือห้องไว้ ยังไม่ได้เงิน
  B: "Reserved",   // ใบจอง
  P: "Reserved",   // จองล่วงหน้า
  C: "Booked",     // สัญญา
  D: "Booked",     // ดาวน์
  T: "Booked",     // โอน
  // ข้อความภาษาไทย/อังกฤษ เผื่อ endpoint อื่นส่งเป็นคำ
  "ว่าง": "Available",
  AVAILABLE: "Available",
  "ยกเลิก": "Available",
  CANCEL: "Available",
  HOLDING: "Reserved",
  HOLD: "Reserved",
  "โฮลด์": "Reserved",
  "โฮลด": "Reserved",
  "ฟรีโฮล": "Reserved",
  "ฟรีโฮลด์": "Reserved",
  FREEHOLD: "Reserved",
  "ใบจอง": "Reserved",
  RESERVED: "Reserved",
  "จองล่วงหน้า": "Reserved",
  "สัญญา": "Booked",
  CONTRACT: "Booked",
  "ดาวน์": "Booked",
  DOWN: "Booked",
  "โอน": "Booked",
  TRANSFER: "Booked",
};

/** แปลงสถานะดิบของ Mango เป็นสถานะ Booking — คืน null เมื่อไม่รู้จัก (จะไม่ถูกซิงก์) */
export function mapMangoStatus(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return MANGO_MAP_STATUS[raw] ?? MANGO_MAP_STATUS[raw.toUpperCase()] ?? null;
}

/**
 * ชื่ออาคารเทียบกันได้ไหม — mapdata กับชุดธุรกรรมของ Mango สะกดไม่ตรงกันในบางตึก
 * เคสจริง: ชุดธุรกรรมใช้ "BARCELON" ส่วน mapdata ใช้ "BARCELONA" ทำให้ทั้งตึก 130 ห้องจับคู่ไม่ได้
 * ส่วน LOVEIT ใช้ชื่อตึกสั้น ๆ ว่า "A" กับ "B" ซึ่งอีกฝั่งอาจเขียนเต็มว่า "BUILDING A"
 * (หน้าเว็บรับมือทั้งสองแบบอยู่แล้วที่ App.tsx — ที่นี่ใช้กติกาเดียวกัน)
 *
 * ยอมให้ตรงกันสามกรณี
 *   1. ชื่อเหมือนกันหลังตัดอักขระที่ไม่ใช่ A-Z0-9
 *   2. ชื่อหนึ่งเป็นคำขึ้นต้นของอีกชื่อ โดยทั้งคู่ยาวอย่างน้อย 4 ตัวอักษร
 *      (สั้นกว่านั้นเสี่ยงจับผิดตึก เช่น "A" ไม่ควรไปตรงกับ "APOLLO")
 *   3. ชื่อยาวลงท้ายด้วยชื่อสั้นแบบเต็มคำ เช่น "BUILDING A" หรือ "LOVEIT A" คู่กับ "A"
 */
export const squashBuilding = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** รวมช่องว่างซ้ำและตัดหัวท้าย เพื่อเทียบแบบเต็มคำ */
const normSpaces = (s) => String(s ?? "").toUpperCase().trim().replace(/\s+/g, " ");

/** ชื่อยาวลงท้ายด้วยชื่อสั้นแบบเต็มคำไหม — "BUILDING A" / "LOVEIT A" ถือว่าเป็นตึก "A" */
function tailWordMatches(longName, shortName) {
  const L = normSpaces(longName);
  const T = normSpaces(shortName);
  if (!L || !T || L === T) return false;
  return L === `BUILDING ${T}` || L.endsWith(` ${T}`);
}

export function buildingMatches(a, b) {
  const x = squashBuilding(a);
  const y = squashBuilding(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))) return true;
  return tailWordMatches(a, b) || tailWordMatches(b, a);
}

/**
 * หาชื่ออาคารใน mapdata ที่ตรงกับชื่อนี้ — คืน null ถ้าไม่เจอ หรือเจอมากกว่าหนึ่ง (กำกวม ไม่เดา)
 * ถ้ามีชื่อที่ตรงเป๊ะอยู่ด้วยให้ใช้ชื่อนั้น ไม่ต้องไปนับว่ากำกวมกับชื่อที่ตรงแบบหลวม ๆ
 */
export function resolveBuildingName(name, knownBuildings) {
  const list = knownBuildings ?? [];
  const exact = list.filter((k) => squashBuilding(k) === squashBuilding(name) && squashBuilding(k));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const hits = list.filter((k) => buildingMatches(name, k));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * เอาสถานะและพื้นที่จาก mapeditor/mapdata มาทับค่าที่คำนวณจาก All_Transaction_Data
 * เพราะชุดธุรกรรมไม่มี Holding ห้องที่ Mango ถือ Holding อยู่จึงออกมาเป็น Available
 *
 * กติกา
 *   - จับคู่ด้วย "อาคาร::รหัสห้อง" ก่อน ถ้าไม่เจอจึงใช้รหัสห้องที่ไม่ซ้ำข้ามอาคาร
 *   - ชื่ออาคารที่สะกดต่างกันสองฝั่ง (BARCELON / BARCELONA) เทียบผ่าน resolveBuildingName()
 *   - สถานะที่แปลงไม่ได้ → ล้าง Status ของแถวนั้น เพื่อให้ planRoomSync ข้ามการซิงก์สถานะ
 *     (ไม่เดา ไม่เปลี่ยนสถานะห้องนั้น) และรายงานไว้
 *   - แถวที่ไม่มีใน mapdata → ปล่อยสถานะเดิมจากชุดธุรกรรมไว้
 * @param {Array} mangoRows แถวจาก mangoRowsToBooking()
 * @param {{byBuildingCode: Map, byCode: Map}} index ผลจาก indexMapStatuses()
 */
export function applyMapStatuses(mangoRows, index) {
  const byBuildingCode = index?.byBuildingCode ?? new Map();
  const byCode = index?.byCode ?? new Map();
  const sizeByBuildingCode = index?.sizeByBuildingCode ?? new Map();
  const sizeByCode = index?.sizeByCode ?? new Map();
  const rows = [];
  const changedStatus = [];
  const unknown = new Map();
  const skipped = [];
  const unmatchedRows = [];
  let matched = 0;
  let unmatched = 0;
  let sizeFilled = 0;

  const knownBuildings = index?.buildings ?? [];
  const aliasCache = new Map();
  /** ชื่ออาคารฝั่งชุดธุรกรรม → ชื่อที่ mapdata ใช้จริง (จำผลไว้ ไม่ต้องคำนวณซ้ำทุกแถว) */
  const aliasOf = (name) => {
    if (!aliasCache.has(name)) aliasCache.set(name, resolveBuildingName(name, knownBuildings));
    return aliasCache.get(name);
  };

  for (const m of mangoRows) {
    const code = comparableCode(m.Room);
    const building = String(m.Building ?? "").trim().toUpperCase();
    let key = `${building}::${code}`;
    // ชื่ออาคารสะกดไม่ตรงกันระหว่าง mapdata กับชุดธุรกรรม → ลองเทียบแบบยืดหยุ่นก่อนยอมแพ้
    if (!byBuildingCode.has(key) && building) {
      const alias = aliasOf(building);
      if (alias && byBuildingCode.has(`${alias}::${code}`)) key = `${alias}::${code}`;
    }
    const raw = byBuildingCode.has(key) ? byBuildingCode.get(key)
      : byCode.has(code) ? byCode.get(code) : undefined;

    // พื้นที่มีเฉพาะใน mapdata — unit master ไม่ส่งมา
    const size = sizeByBuildingCode.has(key) ? sizeByBuildingCode.get(key)
      : sizeByCode.has(code) ? sizeByCode.get(code) : null;
    const withSize = size === null ? {} : { Size: size };
    if (size !== null) sizeFilled++;

    if (raw === undefined) {
      // ไม่มีใน mapdata → ต้องใช้สถานะจากชุดธุรกรรมแทน ซึ่งไม่มี Holding (H)
      // เก็บไว้รายงาน เพราะห้องที่ Mango ตั้ง Holding ไว้จะโผล่เป็นว่างใน Booking
      unmatched++;
      unmatchedRows.push({ project: m.Project, building: m.Building, room: m.Room, statusFromTransactions: m.Status });
      rows.push({ ...m, ...withSize });
      continue;
    }
    matched++;
    const mapped = mapMangoStatus(raw);
    if (!mapped) {
      unknown.set(raw, (unknown.get(raw) || 0) + 1);
      skipped.push({ project: m.Project, building: m.Building, room: m.Room, mangoStatus: raw });
      rows.push({ ...m, ...withSize, Status: "" });
      continue;
    }
    if (mapped !== m.Status) changedStatus.push({ project: m.Project, building: m.Building, room: m.Room, from: m.Status, to: mapped });
    rows.push({ ...m, ...withSize, Status: mapped });
  }

  return {
    rows, matched, unmatched, unmatchedRows, sizeFilled,
    changedStatus,
    skipped,
    unknownStatuses: Object.fromEntries([...unknown].sort((a, b) => b[1] - a[1])),
  };
}

/** รหัสห้องแบบเทียบได้: ตัดตัวอักษรนำหน้าและช่องว่างออก (A101 → 101, A215-216 → 215-216, L7 → 7) */
export const comparableCode = (room) =>
  String(room ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^[A-Z]+/, "");

/** คีย์จับคู่ห้อง: โครงการ + อาคาร + รหัสห้องแบบเทียบได้ */
export const roomKey = (project, building, room) =>
  `${String(project ?? "").trim().toLowerCase()}::${String(building ?? "").trim().toUpperCase()}::${comparableCode(room)}`;

/**
 * ล็อบบี้/พื้นที่ส่วนกลาง ไม่ใช่ยูนิตขาย — Mango ไม่วางไว้บนแปลน mapdata โดยเจตนา
 * กติกาเดียวกับที่ระบบใช้อยู่แล้ว (server/routes/roomAdmin.ts, RoomDetailsModal, MatrixReport)
 */
export const isNonSellableType = (t) => {
  const s = String(t ?? "").trim().toLowerCase();
  return s === "lobby" || s === "robby";
};

/**
 * แยกห้องที่ mapdata ไม่มี ออกเป็นสองกลุ่ม
 *   sellable: ยูนิตขายได้ที่หายไปจากแปลน — ช่องว่างข้อมูลจริง ต้องตามแก้ฝั่ง Mango
 *   lobby:    ล็อบบี้ที่ไม่เปิดขาย — ไม่มีบนแปลนเป็นเรื่องปกติ ไม่ต้องรายงานเป็นรายห้อง
 * ดูประเภทจากฝั่ง Booking เพราะเป็นที่ที่ตั้ง Type ไว้ ไม่ใช่เดาจากชุดข้อมูล Mango
 */
export function splitUnmatched(unmatchedRows, bookingRooms) {
  const lobbyKeys = new Set();
  for (const r of bookingRooms ?? []) {
    if (isNonSellableType(r.Type)) lobbyKeys.add(roomKey(r.Project, r.Building, r.Room));
  }
  const sellable = [];
  const lobby = [];
  for (const u of unmatchedRows ?? []) {
    (lobbyKeys.has(roomKey(u.project, u.building, u.room)) ? lobby : sellable).push(u);
  }
  return { sellable, lobby };
}

const numOf = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return isNaN(n) ? null : n;
};
/** ราคาถือว่าเท่ากันเมื่อต่างกันไม่เกิน 1 บาท (Mango เก็บทศนิยม) */
const samePrice = (a, b) => {
  const x = numOf(a), y = numOf(b);
  if (x === null || y === null) return x === y;
  return Math.abs(x - y) < 1;
};
const sameText = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * @param {Array} mangoRows   แถวจาก mangoRowsToBooking() (Project, Building, Floor, Room, Type, Price, Status)
 * @param {Array} bookingRooms ห้องจาก GET /api/rooms (Project, Building, Floor, Room, Type, Price/PriceTC, Status, Customer, BookingID)
 * @param {{fields?: string[]}} opts
 * @returns {{updates, conflicts, missingInBooking, unchanged, missingInMango, byProject}}
 */
export function planRoomSync(mangoRows, bookingRooms, opts = {}) {
  const fields = new Set(opts.fields?.length ? opts.fields : SYNCABLE_FIELDS);
  const priceMode = PRICE_MODES.includes(opts.priceMode) ? opts.priceMode : DEFAULT_PRICE_MODE;
  const priceScope = PRICE_SCOPES.includes(opts.priceScope) ? opts.priceScope : DEFAULT_PRICE_SCOPE;
  const index = new Map();
  for (const r of bookingRooms) index.set(roomKey(r.Project, r.Building, r.Room), r);

  const updates = [];
  const conflicts = [];
  const missingInBooking = [];
  const staleCustomer = [];
  const quotaPriceDrift = [];
  const missingThaiPrice = [];
  const foreignBelowThai = [];
  const priceSkippedNotAvailable = [];
  const skippedInactive = [];
  const seen = new Set();
  let unchanged = 0;

  for (const m of mangoRows) {
    const key = roomKey(m.Project, m.Building, m.Room);
    const cur = index.get(key);
    if (!cur) { missingInBooking.push({ project: m.Project, building: m.Building, room: m.Room, type: m.Type, price: m.Price, status: m.Status }); continue; }
    seen.add(key);

    // ห้องที่ถูกปิดไว้ไม่รับค่าจาก Mango เลย — ดูเหตุผลที่ isInactiveRoom()
    if (isInactiveRoom(cur)) {
      skippedInactive.push({ project: cur.Project, building: cur.Building, room: cur.Room, status: cur.Status, mangoStatus: m.Status || "" });
      continue;
    }

    const changed = {};
    // ราคาเขียนได้เฉพาะห้องที่ว่างหลังซิงก์รอบนี้ (ดู PRICE_SCOPES) — ห้องที่ขาย/จองแล้วคงราคาเดิม
    const statusAfter = fields.has("status") && m.Status ? m.Status : cur.Status;
    const priceAllowed = priceScope === "all" || sameText(statusAfter, "Available");
    if (fields.has("price") && priceMode === "quota") {
      // asking_price2 → TC และ TQ · asking_price → FQ (ปัดเป็นจำนวนเต็มบาท เทียบแบบต่างไม่ถึง 1 บาทถือว่าเท่า)
      const asking2 = numOf(m.ThaiPrice);
      const asking = numOf(m.Price);
      const thai = asking2 !== null && asking2 > 0 ? Math.round(asking2) : null;
      const foreign = asking !== null && asking > 0 ? Math.round(asking) : null;
      if (thai !== null) {
        if (!samePrice(thai, cur.PriceTC ?? cur.Price)) changed.price = { from: numOf(cur.PriceTC ?? cur.Price), to: thai };
        if (!samePrice(thai, cur.PriceTQ)) changed.priceTQ = { from: numOf(cur.PriceTQ), to: thai };
      } else if (foreign !== null && priceAllowed) {
        // มีราคาต่างชาติแต่ไม่มีราคาไทย — ไม่เอาราคาต่างชาติไปลงช่องไทยแทน
        missingThaiPrice.push({ project: cur.Project, building: cur.Building, room: cur.Room, askingPrice: foreign });
      }
      // ราคาต่างชาติต่ำกว่าราคาไทย = ผิดปกติ (ปกติ FQ แพงกว่า) — ยังทำตามกติกา แต่รายงานให้ไปตรวจใบราคาใน Mango
      if (priceAllowed && thai !== null && foreign !== null && foreign < thai) {
        foreignBelowThai.push({ project: cur.Project, building: cur.Building, room: cur.Room, thaiPrice: thai, foreignPrice: foreign });
      }
      if (foreign !== null && !samePrice(foreign, cur.PriceFQ)) changed.priceFQ = { from: numOf(cur.PriceFQ), to: foreign };
    } else if (fields.has("price") && m.Price !== "" && m.Price !== null && m.Price !== undefined) {
      // ราคาใน Mango มีทศนิยม (2626816.5) — ปัดเป็นจำนวนเต็มบาทให้ตรงกับที่ Booking ใช้แสดงผล
      const target = numOf(m.Price);
      const rounded = target === null ? null : Math.round(target);
      if (rounded !== null && !samePrice(rounded, cur.PriceTC ?? cur.Price)) changed.price = { from: numOf(cur.PriceTC ?? cur.Price), to: rounded };
    }
    if (!priceAllowed && (changed.price || changed.priceTQ || changed.priceFQ)) {
      // ราคาต่างแต่ห้องไม่ว่าง — ไม่เขียน แต่เก็บส่วนต่างไว้ในรายงานให้ตรวจย้อนหลังได้
      const diff = {};
      for (const k of ["price", "priceTQ", "priceFQ"]) if (changed[k]) { diff[k] = changed[k]; delete changed[k]; }
      priceSkippedNotAvailable.push({ project: cur.Project, building: cur.Building, room: cur.Room, status: String(statusAfter ?? ""), changed: diff });
    }
    if (fields.has("status") && m.Status && !sameText(m.Status, cur.Status)) changed.status = { from: cur.Status, to: m.Status };
    if (fields.has("size")) {
      // พื้นที่ถือว่าเท่ากันเมื่อต่างกันไม่ถึง 0.01 ตร.ม. (ทั้งสองระบบเก็บทศนิยมคนละจำนวนตำแหน่ง)
      const target = numOf(m.Size);
      const current = numOf(cur.SizeValue ?? cur.Size);
      if (target !== null && target > 0 && (current === null || Math.abs(target - current) >= 0.01)) {
        changed.size = { from: current, to: target };
      }
    }
    if (fields.has("layout")) {
      if (m.Type && !sameText(m.Type, cur.Type)) changed.type = { from: cur.Type, to: m.Type };
      if (String(m.Floor ?? "") !== "" && !sameText(m.Floor, cur.Floor)) changed.floor = { from: cur.Floor, to: String(m.Floor) };
    }
    if (!Object.keys(changed).length) { unchanged++; continue; }

    // ซ่อนเฉพาะคอลัมน์ที่จะอัปเดตจริง — import จะแตะเฉพาะคอลัมน์ที่ส่งไป
    const row = { Project: cur.Project, Building: cur.Building, Room: cur.Room };
    if (priceMode === "quota" && (changed.price || changed.priceTQ || changed.priceFQ)) {
      // ส่งราคาหลักกับ TC ไปด้วยทุกครั้ง แม้ไม่ได้เปลี่ยน — ตัวนำเข้าคำนวณราคาหลักใหม่ทุกครั้งที่มี
      // คอลัมน์ราคาโควตา ถ้าส่งแต่ FQ ราคาหลักจะกลายเป็นราคาต่างชาติ ทั้งที่ต้องเท่ากับ TC
      const tc = changed.price ? changed.price.to : numOf(cur.PriceTC ?? cur.Price);
      if (tc !== null) { row.Price = tc; row["Price TC"] = tc; }
      if (changed.priceTQ) row["Price TQ"] = changed.priceTQ.to;
      if (changed.priceFQ) row["Price FQ"] = changed.priceFQ.to;
    } else if (changed.price) {
      const to = changed.price.to;
      const oldTC = numOf(cur.PriceTC ?? cur.Price);
      row.Price = to;
      row["Price TC"] = to;
      if (priceMode === "all") { row["Price FQ"] = to; row["Price TQ"] = to; }
      else if (priceMode === "ratio" && oldTC) {
        const scale = (v) => { const x = numOf(v); return x === null ? to : Math.round((x / oldTC) * to); };
        row["Price FQ"] = scale(cur.PriceFQ ?? cur.Price);
        row["Price TQ"] = scale(cur.PriceTQ ?? cur.Price);
      }
      // โหมด tc: ไม่เขียน FQ/TQ — ถ้าเดิมตั้งไว้ไม่เท่า TC ให้รายงานว่าสัดส่วนจะเพี้ยน
      if (priceMode === "tc") {
        const fq = numOf(cur.PriceFQ ?? cur.Price), tq = numOf(cur.PriceTQ ?? cur.Price);
        if (oldTC && ((fq !== null && Math.abs(fq - oldTC) >= 1) || (tq !== null && Math.abs(tq - oldTC) >= 1))) {
          quotaPriceDrift.push({
            project: cur.Project, building: cur.Building, room: cur.Room,
            oldTC, newTC: to,
            keptFQ: fq, keptTQ: tq,
            suggestedFQ: fq === null ? null : Math.round((fq / oldTC) * to),
            suggestedTQ: tq === null ? null : Math.round((tq / oldTC) * to),
          });
        }
      }
    }
    if (changed.status) row.Status = changed.status.to;
    if (changed.size) row.Size = String(changed.size.to);
    if (changed.type) row.Type = changed.type.to;
    if (changed.floor) row.Floor = changed.floor.to;

    const entry = { key, project: cur.Project, building: cur.Building, room: cur.Room, changed, row };
    updates.push(entry);

    // ห้องที่ Mango บอกว่าว่าง แต่ Booking ยังมีข้อมูลลูกค้าค้างอยู่ (ซิงก์นี้ไม่แตะข้อมูลลูกค้า จึงต้องรายงานให้ไปลบเอง)
    if (changed.status && String(changed.status.to) === "Available" && (cur.Customer || cur.Mobile || cur.BookingID)) {
      staleCustomer.push({ project: cur.Project, building: cur.Building, room: cur.Room, customer: cur.Customer || "", mobile: cur.Mobile || "", bookingId: cur.BookingID || "", wasStatus: changed.status.from });
    }

    // ทับสถานะที่กำลังจองอยู่ใน Booking → ต้องรายงาน (Mango ชนะ แต่ต้องตรวจสอบย้อนหลังได้)
    if (changed.status && ACTIVE_STATUSES.includes(String(cur.Status))) {
      conflicts.push({
        project: cur.Project, building: cur.Building, room: cur.Room,
        bookingStatus: cur.Status, mangoStatus: changed.status.to,
        customer: cur.Customer || "", bookingId: cur.BookingID || "", lastUpdate: cur.LastUpdate || "",
      });
    }
  }

  const mangoProjects = new Set(mangoRows.map((m) => String(m.Project ?? "").trim().toLowerCase()));
  const missingInMango = bookingRooms
    .filter((r) => mangoProjects.has(String(r.Project ?? "").trim().toLowerCase()) && !seen.has(roomKey(r.Project, r.Building, r.Room)))
    .map((r) => ({ project: r.Project, building: r.Building, room: r.Room, status: r.Status }));

  const byProject = {};
  for (const u of updates) {
    const b = (byProject[u.project] ||= { updates: 0, price: 0, status: 0, layout: 0, size: 0 });
    b.updates++;
    if (u.changed.price || u.changed.priceTQ || u.changed.priceFQ) b.price++;
    if (u.changed.status) b.status++;
    if (u.changed.type || u.changed.floor) b.layout++;
    if (u.changed.size) b.size++;
  }
  return { updates, conflicts, staleCustomer, quotaPriceDrift, missingThaiPrice, foreignBelowThai, priceSkippedNotAvailable, skippedInactive, missingInBooking, missingInMango, unchanged, byProject, priceMode, priceScope };
}

/** สรุปสั้นๆ สำหรับ log */
/**
 * จัดรายการห้องที่มีข้างเดียว (มีแต่ใน Mango / มีแต่ใน Booking) เป็นบรรทัด log แยกตามโครงการ/อาคาร
 * พิมพ์เฉพาะเลขห้องและสถานะ ไม่มีข้อมูลลูกค้า — จำกัดจำนวนห้องต่อรอบเพื่อไม่ให้ log ยาวเกิน
 * @returns {string[]} บรรทัดละกลุ่ม เช่น "OLYMPUS/APOLLO (2): 999 [Available], A777"
 */
export function formatOneSidedRooms(list, limit = 60) {
  const groups = new Map();
  for (const r of list ?? []) {
    const k = `${r.project}/${r.building || "?"}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const cmp = (a, b) => String(a.room).localeCompare(String(b.room), undefined, { numeric: true });
  const lines = [];
  let shown = 0;
  for (const [k, rows] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    rows.sort(cmp);
    const take = rows.slice(0, Math.max(0, limit - shown));
    shown += take.length;
    if (!take.length) break;
    const names = take.map((r) => (r.status ? `${r.room} [${r.status}]` : String(r.room)));
    lines.push(`${k} (${rows.length}): ${names.join(", ")}${take.length < rows.length ? " …" : ""}`);
  }
  if (shown < (list?.length ?? 0)) lines.push(`… เหลืออีก ${list.length - shown} ห้อง (ดูทั้งหมดด้วย REPORT=ไฟล์.json)`);
  return lines;
}

export const summarizePlan = (plan) => ({
  update: plan.updates.length,
  unchanged: plan.unchanged,
  conflicts: plan.conflicts.length,
  staleCustomer: plan.staleCustomer.length,
  quotaPriceDrift: plan.quotaPriceDrift.length,
  missingThaiPrice: plan.missingThaiPrice.length,
  foreignBelowThai: plan.foreignBelowThai.length,
  priceSkippedNotAvailable: plan.priceSkippedNotAvailable.length,
  skippedInactive: plan.skippedInactive.length,
  missingInBooking: plan.missingInBooking.length,
  missingInMango: plan.missingInMango.length,
});
