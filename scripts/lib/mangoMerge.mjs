/**
 * วางแผน "รวมห้องเป็นยูนิตเดียว" ตามที่ Mango บันทึกไว้ (ฟังก์ชันบริสุทธิ์ ไม่ยิง network)
 *
 * ที่มา: Marina ขายห้องติดกันรวมเป็นยูนิตเดียวหลายรายการ Mango บันทึกเป็นรหัสเดียว
 * เช่น `2024-2025` หรือ `4501-4502-4503` แต่ฝั่ง Booking ยังเป็นห้องแยกกันอยู่ 26 ห้อง
 * (11 ยูนิต) จึงเทียบกับ Mango ไม่ติดทุกรอบ และยังเปิดให้กดจองห้องที่ถูกกลืนไปแล้วได้
 *
 * กติกาที่ผู้ดูแลระบบสั่งไว้ (2 พ.ย. 2026)
 *   1. เอาข้อมูลจาก Mango เป็นหลัก
 *   2. รวมเป็นห้องเดียว **แต่ยังแสดงเลขห้องเดิมทั้งหมด** → เปลี่ยนรหัสห้องเป็นรหัสรวมของ Mango
 *   3. ขนาดและราคาเอาจาก Mango
 *   4. ห้องที่ถูกกลืน "ปิดไว้" ไม่ให้ขาย
 *
 * "ปิดไว้" ในระบบนี้แปลว่าอะไร — เลือกวิธีที่กระทบน้อยที่สุดสามอย่างรวมกัน
 *   - `Status` = Reserved  ← หน้าจองให้กดเลือกได้เฉพาะ Available กับ Waiting Payment
 *                            (src/App.tsx, RoomDetailsModal) จึงเป็นการล็อกที่แน่นอนที่สุด
 *                            ไม่ใช้ Booked เพราะรายงานที่นับจาก status ดิบจะเห็นเป็น "ขายแล้ว"
 *                            ไม่ใช้ Pending เพราะหน้าเว็บมีตัวคืนสถานะ Pending ที่ค้างเกิน 10 นาที
 *                            กลับเป็น Available เอง (src/App.tsx) ห้องจะเปิดขายขึ้นมาใหม่
 *   - `Note` เติมคำว่า NO ACTIVE  ← คำเดียวกับ INACTIVE_NOTE ใน server/lib/rooms.ts
 *                            ทำให้ unifiedStatus() คืน NO_ACTIVE ทับสถานะ Reserved ทุกที่
 *                            (Project Management, API ที่ส่งต่อ Agency Care / Deal D) จึงไม่โป่ง
 *                            ทั้งยอด "จอง" และยอด "ขายแล้ว"
 *   - ไม่แตะรหัสห้องของห้องที่ถูกกลืน  ← ประวัติการแก้ (RoomAudit) และใบจองเก่ายังอ่านรู้เรื่อง
 *
 * ไม่ลบห้องทิ้ง เพราะลบแล้วประวัติหายและกู้ไม่ได้ ถ้าภายหลังอยากเลิกรวมก็เปิดกลับได้ทันที
 */
import { ACTIVE_STATUSES, DEFAULT_PRICE_MODE, comparableCode } from "./mangoSync.mjs";

/**
 * ช่องที่รับค่าจาก Mango ตอนรวมห้อง — เลือกได้ผ่าน env FIELDS ของตัวรัน
 *
 * การปิดห้องที่ถูกกลืนและการเปลี่ยนรหัสห้องเป็นรหัสรวมไม่อยู่ในนี้ เพราะเป็นตัวงานเอง
 * แยกขนาดกับราคาออกมาได้ เผื่อกรณีที่ต้องรีบปิดช่องขายซ้ำก่อนแต่ยังไม่ได้ตรวจราคา
 * (เคสจริง 2 พ.ย. 2026: Harmonia มี 11 ห้องที่ถูกกลืนแล้วยังกดจองได้ ขณะที่ราคา
 *  ของ 7 ยูนิตรวมต่างจาก Mango มากถึง 41% ซึ่งต้องให้ฝ่ายขายยืนยันก่อน)
 */
export const MERGEABLE_FIELDS = ["size", "price"];

/** สถานะที่ใช้ "ปิด" ห้องที่ถูกกลืน — ดูเหตุผลที่หัวไฟล์ */
export const CLOSED_STATUS = "Reserved";

/** คำที่ทำให้ unifiedStatus() คืน NO_ACTIVE — ต้องตรงกับ INACTIVE_NOTE ใน server/lib/rooms.ts */
export const CLOSED_NOTE = "NO ACTIVE";

/** สถานะที่หน้าจองยอมให้กดเลือกได้ (src/App.tsx, RoomDetailsModal) — "ปิดห้อง" คือพาออกจากสองค่านี้ */
export const SELLABLE_STATUSES = ["Available", "Waiting Payment"];

/**
 * ค่าเริ่มต้นของ MAX_* ในตัวรัน (กันแผนบานปลาย ไม่ใช่เป้าหมาย)
 * Marina รอบแรก: 11 ยูนิต · แก้ห้องทั้งหมด 44 ห้อง (รวมห้อง 26 + แก้ชื่ออาคาร 18) เผื่อไว้เล็กน้อย
 */
export const DEFAULT_MAX_UNITS = 15;
export const DEFAULT_MAX_ROOMS = 60;

const txt = (v) => String(v ?? "").trim();
const numOf = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return isNaN(n) ? null : n;
};

/**
 * แยกรหัสรวมของ Mango ออกเป็นเลขห้องย่อย
 *   "2024-2025" → ["2024","2025"] · "A4501-4502-4503" → ["4501","4502","4503"] · "1706" → ["1706"]
 * ต้องเป็นเลขล้วนทุกตัวและห้ามซ้ำ ไม่งั้นถือว่าไม่ใช่รหัสรวม (คืนรหัสเดิมตัวเดียว)
 * เลขห้องที่มีขีดแบบอื่น เช่น "B-12" จึงไม่ถูกเข้าใจผิดว่าเป็นห้องรวม
 */
export function mergedParts(code) {
  const c = comparableCode(code);
  if (!c.includes("-")) return c ? [c] : [];
  const parts = c.split("-").map((s) => s.trim());
  if (parts.length < 2) return c ? [c] : [];
  if (!parts.every((p) => /^\d+$/.test(p))) return [c];
  if (new Set(parts).size !== parts.length) return [c];
  return parts;
}

/** รหัสนี้เป็นห้องรวมไหม */
export const isMergedCode = (code) => mergedParts(code).length > 1;

/** ห้องนี้มีการจอง/ข้อมูลลูกค้าค้างอยู่ไหม — ใช้เลือกว่าจะเก็บห้องไหนไว้เป็นยูนิตรวม */
export function holdsBooking(room) {
  if (ACTIVE_STATUSES.includes(txt(room?.Status))) return true;
  return hasCustomerData(room);
}

/**
 * ห้องนี้ถูก "ปิด" เรียบร้อยแล้วไหม — ตามนิยามที่สคริปต์นี้ใช้เขียน
 * ต้องครบทั้งสองอย่าง: สถานะพาออกจากกลุ่มที่กดจองได้ และหมายเหตุมีคำที่ unifiedStatus() อ่าน
 * ใช้ตัดสินว่าห้องย่อยที่ยังเหลืออยู่ข้างห้องรวมคือ "ปลายทางที่ถูกต้อง" หรือ "ข้อมูลซ้ำที่ต้องตัดสิน"
 */
export const isClosedRoom = (room) =>
  !SELLABLE_STATUSES.includes(txt(room?.Status)) && txt(room?.Note).toUpperCase().includes(CLOSED_NOTE);

/** ห้องนี้มีข้อมูลลูกค้าจริงไหม (ไม่ใช่แค่สถานะที่ตัวซิงก์เขียนไว้) */
export const hasCustomerData = (room) => !!(txt(room?.Customer) || txt(room?.Mobile) || txt(room?.BookingID));

/**
 * ลายนิ้วมือของใบจอง — ใช้ตัดสินว่าห้องหลายห้องเป็น "การขายครั้งเดียวกัน" หรือคนละราย
 * ไม่พิมพ์ชื่อลูกค้าออก log ที่ไหน ใช้แค่เทียบกันเอง
 */
export const saleFingerprint = (room) =>
  [txt(room?.BookingID).toUpperCase(), txt(room?.Customer).toLowerCase(), txt(room?.Mobile).replace(/\D/g, "")].join("::");

/**
 * รหัสห้องที่ถูกทำเครื่องหมายว่าไม่ขายแล้ว เช่น "1409 NO ACTIVE", "2005- NO ACTIVE"
 * ครอบคลุมการสะกดผิดที่พบในข้อมูลจริงด้วย ("907 NO ACTICE", "NO ACTVE")
 * กว้างกว่า INACTIVE_SUFFIX ใน server/lib/rooms.ts เพราะตัวนั้นใช้กับ "ชื่อโครงการ" ที่สะกดมาตรฐานกว่า
 */
export const MARKED_INACTIVE_CODE = /[\s\-–—(]+(?:NO|NOT|IN)\s*ACT/i;
export const codeMarkedInactive = (code) => MARKED_INACTIVE_CODE.test(String(code ?? ""));

/** เติมข้อความลงหมายเหตุแบบไม่ซ้ำ และไม่ให้ยาวเกินขอบเขตของ API (2000 ตัวอักษร) */
export function appendNote(current, ...additions) {
  let note = txt(current);
  for (const add of additions) {
    const piece = txt(add);
    if (!piece) continue;
    if (note.toUpperCase().includes(piece.toUpperCase())) continue;
    const next = note ? `${note} | ${piece}` : piece;
    if (next.length > 2000) break;
    note = next;
  }
  return note;
}

/**
 * ราคาแยกตามโควตาของ "โหมดเดิม" (ratio / tc / all) ที่เอา asking_price ไปลง TC
 * กติกาเดียวกับ planRoomSync() ใน mangoSync.mjs (มีเทสคุมว่าให้ผลเหมือนกัน)
 *   ratio คงสัดส่วนเดิมของห้องที่เก็บไว้ · tc เขียนเฉพาะราคาหลัก+TC · all เท่ากันหมด
 * โหมดเริ่มต้นตอนนี้คือ quota (asking_price2 → TC/TQ · asking_price → FQ) ซึ่งอยู่ใน sizePriceBody()
 */
export function quotaPrices(room, price, mode = "ratio") {
  const to = Math.round(price);
  const oldTC = numOf(room?.PriceTC ?? room?.Price);
  if (mode === "all") return { PriceTC: to, PriceFQ: to, PriceTQ: to };
  if (mode === "ratio" && oldTC) {
    const scale = (v) => { const x = numOf(v); return x === null ? to : Math.round((x / oldTC) * to); };
    return { PriceTC: to, PriceFQ: scale(room?.PriceFQ ?? room?.Price), PriceTQ: scale(room?.PriceTQ ?? room?.Price) };
  }
  return { PriceTC: to };
}

/**
 * ตัวอักษรนำหน้ารหัสห้อง เช่น "A819" → "A" · "2024" → ""
 *
 * LOVEIT ใช้รหัสแบบ A819 / B1201 (ตัวอักษรคือตึก) ส่วน Mango เก็บรหัสห้องรวมเป็น
 * "819-820" เฉยๆ ถ้าเอามาใช้ตรงๆ ห้องรวมจะกลายเป็นห้องเดียวในโครงการที่ไม่มีตัวอักษรนำหน้า
 * ผิดจากห้องอื่นทั้งโครงการ และหลุดลำดับเวลาเรียง (compareRoomCodes เรียงตามคำนำหน้าก่อน)
 *
 * จึงคงตัวอักษรของห้องที่เก็บไว้ → "A819-820" ซึ่งยังจับคู่กับ Mango ได้
 * เพราะ comparableCode() ตัดตัวอักษรนำหน้าออกทั้งสองฝั่งอยู่แล้ว
 * โครงการที่รหัสห้องเป็นตัวเลขล้วน (Marina) ไม่มีคำนำหน้า ผลจึงเหมือนเดิมทุกประการ
 */
export const codePrefix = (code) => (String(code ?? "").trim().toUpperCase().match(/^[A-Z]+/) ?? [""])[0];

/** คีย์ค้นห้อง: โครงการ + อาคาร + รหัสห้องแบบเทียบได้ (ชื่ออาคารต้องถูกแปลงให้ตรงกันมาก่อน) */
const keyOf = (project, building, room) =>
  `${txt(project).toLowerCase()}::${txt(building).toUpperCase()}::${comparableCode(room)}`;

/**
 * เปลี่ยนชื่ออาคารฝั่ง Booking ให้ตรงกับที่ Mango ใช้ (คืนห้องชุดใหม่ ไม่แก้ของเดิม)
 * เคสจริง: Marina 18 ห้องเก็บอาคารเป็น VICTORIA ส่วนอีก ~680 ห้องเก็บเป็น MGB
 * ฝั่ง Mango แปลง VICTORIA → MGB อยู่แล้ว (MANGO_BUILDING_MAP) 18 ห้องนี้จึงจับคู่ไม่ติด
 * @param {Array} rooms ห้องจาก /api/admin/rooms/list
 * @param {Record<string,string>} renames { VICTORIA: "MGB" }
 * @param {{project?: string}} opts จำกัดเฉพาะโครงการนี้ (ไม่ใส่ = ทุกโครงการที่โหลดมา)
 */
export function planBuildingRenames(rooms, renames = {}, opts = {}) {
  const map = new Map(Object.entries(renames).map(([k, v]) => [txt(k).toUpperCase(), txt(v).toUpperCase()]));
  const only = opts.project ? txt(opts.project).toLowerCase() : null;
  const changes = [];
  const renamed = [];
  for (const r of rooms ?? []) {
    if (only && txt(r.Project).toLowerCase() !== only) { renamed.push(r); continue; }
    const from = txt(r.Building).toUpperCase();
    const to = map.get(from);
    if (!to || to === from) { renamed.push(r); continue; }
    changes.push({ id: r.id, version: r.version, project: r.Project, room: r.Room, from, to });
    renamed.push({ ...r, Building: to });
  }
  return { changes, rooms: renamed };
}

/**
 * ห้องที่ "ถูกกลืนไปแล้ว" ตามรหัสห้อง แต่ยังปิดไม่สนิท
 *
 * ที่มา: Marina มีห้อง 7 ห้องที่คนเคยทำเครื่องหมายไว้ในรหัสห้องเอง ("1409 NO ACTIVE",
 * "2005- NO ACTIVE", "907 NO ACTICE") เพราะถูกรวมไปกับห้องข้างๆ แล้ว
 * แต่เครื่องหมายอยู่แค่ในรหัสห้อง ซึ่ง**ไม่มีโค้ดส่วนไหนอ่าน** — หน้าจองดูแต่ `Status`
 * และรายงานดู `Note` ผ่าน unifiedStatus() ห้องพวกนี้จึงยังกดจองได้ถ้าสถานะเป็น Available
 *
 * แผนนี้ปิดให้สนิท: ตั้งสถานะเป็น Reserved (ถ้ายังขายได้) และเติม NO ACTIVE ลงหมายเหตุ
 * ไม่แก้รหัสห้อง — เป็นร่องรอยที่คนเคยทำไว้ และยังใช้ไล่เทียบกับของเดิมได้
 */
export function planOrphanClosures(rooms, opts = {}) {
  const only = opts.project ? txt(opts.project).toLowerCase() : null;
  const close = [];
  const alreadyClosed = [];
  for (const r of rooms ?? []) {
    if (only && txt(r.Project).toLowerCase() !== only) continue;
    if (!codeMarkedInactive(r.Room)) continue;
    const sellable = SELLABLE_STATUSES.includes(txt(r.Status));
    const noteMarked = txt(r.Note).toUpperCase().includes(CLOSED_NOTE);
    if (!sellable && noteMarked) { alreadyClosed.push({ project: r.Project, room: r.Room, status: r.Status }); continue; }
    close.push({
      id: r.id, version: r.version, project: r.Project, building: r.Building, room: r.Room, status: r.Status,
      sellable, noteMarked,
      body: sellable ? { Status: CLOSED_STATUS } : {},
      note: r.Note ?? "", noteAdd: [CLOSED_NOTE],
    });
  }
  return { close, alreadyClosed };
}

/**
 * วางแผนรวมห้องตามรหัสรวมที่ Mango มี
 * @param {Array} mangoRows  แถวจาก mangoRowsToBooking() + applyMapStatuses() (มี Size/Price/Status)
 * @param {Array} bookingRooms ห้องจาก /api/admin/rooms/list (ต้องมี id และ version)
 * @param {{project?: string, priceMode?: string}} opts
 */
export function planMergedUnits(mangoRows, bookingRooms, opts = {}) {
  const only = opts.project ? txt(opts.project).toLowerCase() : null;
  const priceMode = opts.priceMode ?? DEFAULT_PRICE_MODE;
  const fields = opts.fields ?? MERGEABLE_FIELDS;

  const byKey = new Map();
  /** รหัสห้อง → ห้องทั้งหมดที่ใช้รหัสนี้ในโครงการเดียวกัน (ไว้เผื่อชื่ออาคารไม่ตรง) */
  const byProjectCode = new Map();
  for (const r of bookingRooms ?? []) {
    if (only && txt(r.Project).toLowerCase() !== only) continue;
    byKey.set(keyOf(r.Project, r.Building, r.Room), r);
    const pc = `${txt(r.Project).toLowerCase()}::${comparableCode(r.Room)}`;
    if (!byProjectCode.has(pc)) byProjectCode.set(pc, []);
    byProjectCode.get(pc).push(r);
  }
  /** หาห้อง: ตรงอาคารก่อน ถ้าไม่เจอจึงใช้รหัสห้องที่ไม่ซ้ำในโครงการ (ซ้ำ = ไม่เดา) */
  const find = (project, building, code) => {
    const exact = byKey.get(keyOf(project, building, code));
    if (exact) return exact;
    const list = byProjectCode.get(`${txt(project).toLowerCase()}::${comparableCode(code)}`) ?? [];
    return list.length === 1 ? list[0] : null;
  };

  const units = [];
  const align = [];
  const alreadyMerged = [];
  const conflicts = [];
  const notInBooking = [];
  const seenCode = new Set();

  for (const m of mangoRows ?? []) {
    if (only && txt(m.Project).toLowerCase() !== only) continue;
    const parts = mergedParts(m.Room);
    if (parts.length < 2) continue;
    const combined = parts.join("-");
    if (seenCode.has(keyOf(m.Project, m.Building, combined))) continue;
    seenCode.add(keyOf(m.Project, m.Building, combined));

    const whole = find(m.Project, m.Building, combined);
    const found = parts.map((p) => ({ part: p, room: find(m.Project, m.Building, p) }));
    const present = found.filter((f) => f.room);
    const missing = found.filter((f) => !f.room).map((f) => f.part);

    // Booking มีห้องรวมอยู่แล้ว
    if (whole) {
      /**
       * ห้องย่อยที่ยังเหลืออยู่ข้างห้องรวมเป็นเรื่องปกติ — สคริปต์นี้ไม่ลบห้อง มันปิดไว้
       * ("2025" ยังชื่อ "2025" อยู่ข้าง "2024-2025") จึงไม่ใช่ข้อมูลซ้ำถ้าปิดเรียบร้อยแล้ว
       * เตือนเฉพาะห้องที่ยังปิดไม่สนิท ซึ่งเป็นห้องที่ยังกดจองได้จริงหรือรายงานยังนับเป็นห้องขาย
       */
      const stillOpen = present.filter((f) => !isClosedRoom(f.room));
      if (stillOpen.length) {
        conflicts.push({
          reason: "duplicate", project: m.Project, building: m.Building, code: combined,
          rooms: stillOpen.map((f) => ({ room: f.room.Room, status: f.room.Status, note: txt(f.room.Note) })),
          detail: `Booking มีห้องรวม ${whole.Room} อยู่แล้ว แต่ห้องย่อย ${stillOpen.map((f) => `${f.room.Room} (${f.room.Status})`).join(", ")} ยังปิดไม่สนิท — ต้องตัดสินด้วยคนก่อน`,
        });
        continue;
      }
      const closedParts = present.map((f) => f.room.Room);
      // รหัสห้องตรงแล้ว แต่ขนาด/ราคาอาจยังเป็นของห้องเดี่ยว — ปรับให้ตรง Mango ด้วย
      // ทำที่นี่แทนการรันตัวซิงก์ทั้งโครงการ เพราะตัวซิงก์จะแตะราคาทุกห้องที่ต่างกัน (Marina 213 ห้อง)
      // ส่วนที่ผู้ดูแลระบบสั่งคือ "ขนาดราคาเอาจาก Mango" ของ **ห้องที่รวมแล้ว** เท่านั้น
      const body = sizePriceBody(m, whole, priceMode, fields);
      const entry = {
        project: m.Project, building: whole.Building, code: combined, room: whole.Room, status: whole.Status, closedParts,
        mango: { size: numOf(m.Size), price: numOf(m.Price), status: txt(m.Status) || null },
        before: { size: numOf(whole.SizeValue ?? whole.Size), priceTC: numOf(whole.PriceTC ?? whole.Price) },
      };
      if (Object.keys(body).length) align.push({ ...entry, id: whole.id, version: whole.version, body });
      else alreadyMerged.push(entry);
      continue;
    }

    if (!present.length) {
      notInBooking.push({ project: m.Project, building: m.Building, code: combined, parts });
      continue;
    }

    // เลือกห้องที่จะเก็บไว้เป็นยูนิตรวม — ห้องที่ถือข้อมูลลูกค้าต้องเป็นห้องที่เก็บ
    // ไม่งั้นข้อมูลลูกค้าจะไปค้างอยู่บนห้องที่ถูกปิด
    const holders = present.filter((f) => holdsBooking(f.room));
    /**
     * ห้องที่มีข้อมูลลูกค้าจริง — ต่างจากห้องที่แค่สถานะไม่ว่าง
     * ยูนิตที่ขายรวมไปแล้วมักถูกบันทึกเป็นใบจองใบเดียวกระจายอยู่ทุกห้องย่อย
     * ถ้าใบจองเดียวกันทั้งหมด การรวมไม่ทำให้ใบจองหาย จึงรวมได้
     * ส่วนห้องที่ "ไม่ว่าง" เพราะตัวซิงก์เขียนสถานะไว้เฉยๆ ไม่มีอะไรต้องรักษา
     */
    const withData = present.filter((f) => hasCustomerData(f.room));
    const prints = new Set(withData.map((f) => saleFingerprint(f.room)));
    if (prints.size > 1) {
      const ids = withData.map((f) => `${f.room.Room}=${txt(f.room.BookingID) || "ไม่มีเลขที่จอง"}`).join(", ");
      conflicts.push({
        reason: "two-bookings", project: m.Project, building: m.Building, code: combined,
        rooms: withData.map((f) => ({ room: f.room.Room, status: f.room.Status, bookingId: txt(f.room.BookingID) })),
        detail: `มีใบจองคนละรายอยู่ ${withData.length} ห้อง (${ids}) — รวมแล้วจะเหลือใบเดียว ต้องตัดสินด้วยคนก่อน`,
      });
      continue;
    }
    const sharedSale = withData.length > 1;
    const keepEntry = withData[0] ?? holders[0] ?? present[0];
    const keep = keepEntry.room;
    const absorb = present.filter((f) => f.room.id !== keep.id).map((f) => f.room);
    /** รหัสที่จะเขียนลงห้องจริง — คงตัวอักษรตึกของห้องที่เก็บไว้ (LOVEIT: A819 → A819-820) */
    const newCode = `${codePrefix(keep.Room)}${combined}`;

    // ขนาดและราคาจาก Mango — ไม่มีก็ไม่เขียน (ไม่เดา) แต่รายงานไว้
    const size = numOf(m.Size);
    const price = numOf(m.Price);
    const keepBody = { Room: newCode, ...sizePriceBody(m, keep, priceMode, fields) };

    units.push({
      project: keep.Project, building: keep.Building, code: newCode, parts,
      mango: { size, price, status: txt(m.Status) || null, type: txt(m.Type) || null },
      missingParts: missing,
      sharedSale,
      holders: holders.map((f) => ({ room: f.room.Room, status: f.room.Status })),
      keep: {
        id: keep.id, version: keep.version, room: keep.Room, status: keep.Status,
        heldBooking: holdsBooking(keep),
        hasCustomerData: hasCustomerData(keep),
        body: keepBody,
        // ข้อความที่จะ "เติม" ลงหมายเหตุ (ไม่ใช่ทับ) — รวมเป็นหมายเหตุจริงที่ patchOperations()
        note: keep.Note ?? "",
        noteAdd: [`รวมห้อง ${present.map((f) => f.room.Room).join("+")} เป็นยูนิตเดียวตาม Mango`],
        before: { size: numOf(keep.SizeValue ?? keep.Size), priceTC: numOf(keep.PriceTC ?? keep.Price) },
      },
      close: absorb.map((r) => ({
        id: r.id, version: r.version, room: r.Room, status: r.Status,
        body: { Status: CLOSED_STATUS },
        note: r.Note ?? "",
        noteAdd: [`รวมเข้ากับห้อง ${newCode} ตาม Mango`, CLOSED_NOTE],
      })),
    });
  }

  return { units, align, alreadyMerged, conflicts, notInBooking };
}

/**
 * ช่องขนาด/ราคาที่ต้องเขียน เมื่อเทียบกับค่าที่ห้องมีอยู่แล้ว
 * Mango ไม่ส่งค่ามา หรือค่าตรงกันอยู่แล้ว → ไม่เขียนช่องนั้น (ไม่เดา ไม่ทำให้ version ขยับเปล่าๆ)
 * เกณฑ์ "เท่ากัน" เดียวกับ planRoomSync(): พื้นที่ต่างไม่ถึง 0.01 ตร.ม. · ราคาต่างไม่ถึง 1 บาท
 */
export function sizePriceBody(mangoRow, room, priceMode = DEFAULT_PRICE_MODE, fields = MERGEABLE_FIELDS) {
  const want = new Set(fields ?? []);
  const body = {};
  if (want.has("size")) {
    const size = numOf(mangoRow?.Size);
    const curSize = numOf(room?.SizeValue ?? room?.Size);
    if (size !== null && size > 0 && (curSize === null || Math.abs(size - curSize) >= 0.01)) body.Size = size;
  }
  if (want.has("price") && priceMode === "quota") {
    // กติกาเดียวกับ planRoomSync(): asking_price2 → TC และ TQ · asking_price → FQ
    // Mango ไม่มี asking_price2 → ไม่แตะ TC/TQ (ไม่เอาราคาต่างชาติไปลงช่องไทย)
    const differs = (to, cur) => { const c = numOf(cur); return c === null || Math.abs(to - c) >= 1; };
    const thai = numOf(mangoRow?.ThaiPrice);
    const foreign = numOf(mangoRow?.Price);
    if (thai !== null && thai > 0) {
      const to = Math.round(thai);
      if (differs(to, room?.PriceTC ?? room?.Price)) body.PriceTC = to;
      if (differs(to, room?.PriceTQ)) body.PriceTQ = to;
    }
    if (foreign !== null && foreign > 0) {
      const to = Math.round(foreign);
      if (differs(to, room?.PriceFQ)) body.PriceFQ = to;
    }
  } else if (want.has("price")) {
    const price = numOf(mangoRow?.Price);
    const curTC = numOf(room?.PriceTC ?? room?.Price);
    if (price !== null && price > 0 && (curTC === null || Math.abs(Math.round(price) - curTC) >= 1)) {
      Object.assign(body, quotaPrices(room, price, priceMode));
    }
  }
  return body;
}

/**
 * รวมแผนทั้งหมดเป็นรายการ PATCH ทีละห้อง — ห้องเดียวได้ PATCH เดียวเท่านั้น
 * (ห้องที่ต้องทั้งเปลี่ยนชื่ออาคารและเปลี่ยนรหัสห้องจะถูกยุบเป็นคำสั่งเดียว
 *  ไม่งั้นคำสั่งที่สองจะชน 409 เพราะ version ขยับไปแล้ว)
 *
 * ลำดับสำคัญ: **ปิดห้องที่ถูกกลืนก่อน** แล้วจึงเปลี่ยนรหัสห้องที่เก็บไว้
 * ถ้าทำกลับกันแล้วคำสั่งปิดพลาด จะเหลือห้องที่ยังเปิดขายคู่กับยูนิตรวม = เสี่ยงขายซ้ำ
 */
export function patchOperations({ buildingChanges = [], units = [], align = [], orphanClosures = [] } = {}) {
  const ops = new Map();
  /**
   * @param entry {{id, version, body, note?, noteAdd?}} ส่วนของแผนที่จะเขียนลงห้องนี้
   * หมายเหตุส่งมาเป็น "ข้อความที่จะเติม" (noteAdd) พร้อมหมายเหตุเดิม (note)
   * จึงรวมจากหลายแผนได้โดยไม่ทับกันและไม่ซ้ำ รันซ้ำก็ได้ผลเท่าเดิม
   */
  const add = (entry, label, kind, order) => {
    if (!ops.has(entry.id)) {
      ops.set(entry.id, { id: entry.id, version: entry.version, label, body: {}, kinds: [], order, note: entry.note ?? "", noteAdd: [] });
    }
    const op = ops.get(entry.id);
    Object.assign(op.body, entry.body);
    for (const a of entry.noteAdd ?? []) if (!op.noteAdd.includes(a)) op.noteAdd.push(a);
    if (!op.kinds.includes(kind)) op.kinds.push(kind);
    op.order = Math.min(op.order, order);
  };

  for (const u of units) {
    for (const c of u.close) add(c, `${u.project}/${u.building}/${c.room}`, "close", 0);
  }
  // ปิดห้องที่ถูกกลืนไปก่อนหน้านี้แล้วแต่ยังปิดไม่สนิท — ทำก่อนเหมือนกัน เป็นการปิดล้วนๆ
  for (const o of orphanClosures) add(o, `${o.project}/${o.building}/${o.room}`, "orphan", 0);
  for (const u of units) {
    add(u.keep, `${u.project}/${u.building}/${u.keep.room}`, "merge", 1);
  }
  for (const a of align) {
    add(a, `${a.project}/${a.building}/${a.room}`, "align", 1);
  }
  for (const b of buildingChanges) {
    add({ id: b.id, version: b.version, body: { Building: b.to } }, `${b.project}/${b.from}/${b.room}`, "building", 2);
  }
  const out = [];
  for (const op of [...ops.values()].sort((a, b) => a.order - b.order)) {
    const { note, noteAdd, ...rest } = op;
    const next = appendNote(note, ...noteAdd);
    out.push({ ...rest, body: next === String(note ?? "").trim() ? rest.body : { ...rest.body, Note: next } });
  }
  return out;
}

/** สรุปสั้นๆ สำหรับ log */
export const summarizeMergePlan = (plan) => ({
  units: plan.units.length,
  rename: plan.units.length,
  close: plan.units.reduce((s, u) => s + u.close.length, 0),
  sharedSale: plan.units.filter((u) => u.sharedSale).length,
  align: plan.align.length,
  alreadyMerged: plan.alreadyMerged.length,
  conflicts: plan.conflicts.length,
  notInBooking: plan.notInBooking.length,
});
