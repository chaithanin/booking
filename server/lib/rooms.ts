import type { Room as DbRoom } from "@prisma/client";

/** รูปแบบข้อมูลห้องที่ frontend ใช้ (เหมือน Google Sheet เดิม) */
export interface ClientRoom {
  Project: string;
  Building: string;
  Floor: string;
  Room: string;
  Status: string;
  Size: string;
  SizeValue: number;
  View: string;
  Price: number;
  PriceTC: number;
  PriceFQ: number;
  PriceTQ: number;
  Type: string;
  LastUpdate: string;
  Note: string;
  Customer: string;
  Mobile: string;
  Sale: string;
  Agency: string;
  Quota: string;
  Payment: string;
  BookingID: string;
  BookingTime: string;
  Direction: string;
  ImageUrl: string;
  /** รูปของ "แบบห้อง" ที่ห้องนี้ใช้ — ไม่ได้เก็บที่ห้อง แต่แนบมาให้หน้าจองใช้เป็นรูปสำรอง */
  TypeImageUrl?: string;
  /** จำนวนห้องนอนของแบบห้องที่ห้องนี้ใช้ (0 = สตูดิโอ) — ไม่ได้เก็บที่ห้อง แต่หน้าจองใช้กรอง/ค้นหา */
  Bedrooms?: number;
  locked_by?: string;
  lock_expires_at?: number;
}

export const ROOM_STATUSES = ["Available", "Reserved", "Pending", "Waiting Payment", "Booked"] as const;

/** สถานะที่ถือว่าเป็น "การกันห้องระหว่างทำรายการ" และมีกำหนดหมดอายุ */
export const HOLD_STATUSES = ["Pending", "Waiting Payment"] as const;

/**
 * ห้องนี้เป็นการกันห้องที่ค้างจริงไหม
 *
 * เดิมระบบปล่อยห้องที่ค้าง Pending/Waiting Payment เกิน 10 นาทีกลับเป็น Available ทุกครั้งที่มีคนเปิดหน้าห้อง
 * แต่ตัวซิงก์ Mango ก็เขียนสถานะเหล่านี้เหมือนกัน เช่น "สัญญา" ของ Mango → Waiting Payment
 * ซึ่งเป็นสถานะระยะยาว ไม่ใช่การกันห้องชั่วคราว ผลคือห้องเด้งกลับเป็นว่างทุก 10 นาที
 * แล้วซิงก์รอบถัดไปก็เขียนกลับ วนอยู่แบบนั้น และการปล่อยห้องยังล้างชื่อลูกค้าทิ้งด้วย
 *
 * การกันห้องจริงต้องมีร่องรอยของการทำรายการ: ชื่อลูกค้า เบอร์โทร เลขที่จอง หรือการล็อกโดยผู้ใช้
 * ห้องที่ไม่มีอะไรเลยคือสถานะที่ระบบอื่นเขียนไว้ ไม่ใช่ของค้าง จึงไม่ต้องปล่อย
 */
export function isStaleHold(
  room: { status: string; lastUpdate: Date | string; customer?: string; mobile?: string; bookingId?: string; lockedBy?: string | null },
  cutoff: Date,
): boolean {
  if (!HOLD_STATUSES.includes(room.status as (typeof HOLD_STATUSES)[number])) return false;
  const at = room.lastUpdate instanceof Date ? room.lastUpdate : new Date(room.lastUpdate);
  if (!(at.getTime() < cutoff.getTime())) return false;
  const held = [room.customer, room.mobile, room.bookingId].some((v) => String(v ?? "").trim() !== "")
    || String(room.lockedBy ?? "").trim() !== "";
  return held;
}

const INACTIVE_SUFFIX = /[\s\-–—]*\(?\b(?:NO\s*ACTIVE|NO\s*ACTVE|NOT\s*ACTIVE|INACTIVE|IN\s*ACTIVE)\b\)?\s*$/i;

/**
 * รวมชื่อโครงการที่สะกดต่างกันให้เป็นชื่อเดียว เช่น
 * "MARINA GOLDEN BAY VICTORIA NO ACTIVE", "MARINA GOLDEN BAY VICTORIA- NO ACTVE" → "MARINA GOLDEN BAY VICTORIA"
 * คืนค่า inactive = true ถ้าชื่อเดิมมีคำว่า NO ACTIVE
 */
/** ชื่อย่อ/สะกดอื่นของโครงการเดียวกัน → ชื่อตามแท็บของแอป (เทียบแบบไม่สนตัวพิมพ์ใหญ่/เล็ก) */
const PROJECT_ALIASES: [RegExp, string][] = [
  [/^(MARINA\s*GOLDEN\s*BAY(\s*VICTORIA)?|MGB(\s*VICTORIA)?)$/i, "MARINA GOLDEN BAY VICTORIA"],
];

export function canonicalProjectName(raw: unknown): { name: string; inactive: boolean } {
  let name = String(raw ?? "").replace(/\s+/g, " ").trim();
  const inactive = INACTIVE_SUFFIX.test(name);
  if (inactive) name = name.replace(INACTIVE_SUFFIX, "");
  name = name.replace(/[\s\-–—]+$/g, "").replace(/\s+/g, " ").trim();
  const alias = PROJECT_ALIASES.find(([re]) => re.test(name));
  if (alias) name = alias[1];
  return { name, inactive };
}

export const INACTIVE_NOTE = "NO ACTIVE";
export type RoomStatus = (typeof ROOM_STATUSES)[number];

/** ฟิลด์ข้อมูลส่วนบุคคล/การขาย ที่ผู้ไม่ได้ล็อกอินต้องไม่เห็น (SEC-01) */
export const PRIVATE_ROOM_FIELDS = ["Customer", "Mobile", "Sale", "Agency", "BookingID", "BookingTime", "Payment"] as const;

/** ปกปิดข้อมูลลูกค้า/การขายสำหรับผู้ที่ไม่ได้ล็อกอิน — คงสถานะ ราคา โควตา แผนผังไว้ให้หน้าสาธารณะใช้ได้ */
export function maskClientRoom(room: ClientRoom): ClientRoom {
  const { locked_by: _lockedBy, lock_expires_at, ...rest } = room;
  return { ...rest, Customer: "", Mobile: "", Sale: "", Agency: "", BookingID: "", BookingTime: "", Payment: "", ...(lock_expires_at ? { lock_expires_at } : {}) };
}

/**
 * ราคาห้องที่ไม่ว่าง (จอง/รอชำระ/ขายแล้ว) ไม่ส่งให้ผู้ใช้ทั่วไป — แสดงเฉพาะห้อง Available
 * ตั้งเป็น 0 ที่ "สำเนาที่ส่งออก" เท่านั้น ราคาในฐานข้อมูลไม่ถูกแตะ และกลับมาเองเมื่อห้องกลับเป็น Available
 * (หน้าเว็บแสดง 0 เป็น "-" และแสดงสถานะแทนราคาอยู่แล้ว)
 */
export const PRICE_FIELDS = ["Price", "PriceTC", "PriceTQ", "PriceFQ"] as const;
export function maskClientRoomPrices(room: ClientRoom): ClientRoom {
  if (room.Status === "Available") return room;
  return { ...room, Price: 0, PriceTC: 0, PriceTQ: 0, PriceFQ: 0 };
}

/** สิ่งที่ห้องได้จากแม่แบบของมัน */
export interface TypeInfo {
  imageUrl: string;
  /** null = แม่แบบไม่ได้บอกไว้ */
  bedrooms: number | null;
}

/**
 * ดัชนีข้อมูลแม่แบบ: "โครงการ::ชื่อแบบ" → รูปกับจำนวนห้องนอน
 *
 * ห้องกับแบบห้องผูกกันด้วยชื่อเท่านั้น (Room.type ↔ RoomType.name) ไม่มี id เชื่อม
 * และคนละโครงการตั้งชื่อแบบซ้ำกันได้ จึงต้องใส่ชื่อโครงการเป็นส่วนหนึ่งของกุญแจ
 * ไม่งั้นข้อมูลของอีกโครงการจะข้ามมาโผล่ที่นี่
 */
export function indexTypeInfo(
  types: { name: string; imageUrl?: string | null; bedrooms?: number | null; project: { name: string } }[],
): Map<string, TypeInfo> {
  const out = new Map<string, TypeInfo>();
  for (const t of Array.isArray(types) ? types : []) {
    const name = String(t?.name ?? "").trim();
    const project = String(t?.project?.name ?? "").trim();
    if (!name || !project) continue;
    const n = Number(t?.bedrooms);
    out.set(`${project.toLowerCase()}::${name.toLowerCase()}`, {
      imageUrl: String(t?.imageUrl ?? "").trim(),
      bedrooms: Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null,
    });
  }
  return out;
}

/** ข้อมูลแม่แบบของห้องนี้ — null เมื่อหาแม่แบบไม่เจอ */
export function typeInfoFor(room: { project: string; type: string }, index: Map<string, TypeInfo>): TypeInfo | null {
  const project = String(room?.project ?? "").trim();
  const type = String(room?.type ?? "").trim();
  if (!project || !type) return null;
  return index.get(`${project.toLowerCase()}::${type.toLowerCase()}`) ?? null;
}

export function toClientRoom(r: DbRoom, opts: { public?: boolean } = {}): ClientRoom {
  const full = toFullClientRoom(r);
  return opts.public ? maskClientRoom(full) : full;
}

function toFullClientRoom(r: DbRoom): ClientRoom {
  const lockActive = !!r.lockedBy && !!r.lockExpires && r.lockExpires.getTime() > Date.now();
  return {
    Project: r.project,
    Building: r.building,
    Floor: r.floor,
    Room: r.room,
    Status: r.status,
    Size: r.size,
    SizeValue: r.sizeValue,
    View: r.view,
    Price: r.price,
    PriceTC: r.priceTC,
    PriceFQ: r.priceFQ,
    PriceTQ: r.priceTQ,
    Type: r.type,
    LastUpdate: r.lastUpdate.toISOString(),
    Note: r.note,
    Customer: r.customer,
    Mobile: r.mobile,
    Sale: r.sale,
    Agency: r.agency,
    Quota: r.quota,
    Payment: r.payment,
    BookingID: r.bookingId,
    BookingTime: r.bookingTime ? r.bookingTime.toISOString() : "",
    Direction: r.direction,
    ImageUrl: r.imageUrl,
    ...(lockActive ? { locked_by: r.lockedBy!, lock_expires_at: r.lockExpires!.getTime() } : {}),
  };
}

const parseNum = (val: unknown): number => {
  if (typeof val === "number") return isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const n = Number(val.replace(/[^0-9.-]+/g, ""));
    return isNaN(n) ? 0 : n;
  }
  return 0;
};

/**
 * แปลงคำสถานะแบบเข้มงวด — คืน null ถ้าคำที่ส่งมาไม่ตรงกับสถานะใดเลย
 *
 * ใช้กับ API ที่รับสถานะจากผู้ใช้ เพราะ normalizeStatus() แปลงคำที่ไม่รู้จักเป็น "Available"
 * ซึ่งเป็นการล้างข้อมูลลูกค้าทิ้ง คำพิมพ์ผิดจึงต้องถูกปฏิเสธ ไม่ใช่ตีความเอาเอง
 */
export function parseStatus(raw: unknown): RoomStatus | null {
  const s = String(raw ?? "").trim();
  const u = s.toUpperCase();
  if (u === "AVAILABLE" || s === "ว่าง") return "Available";
  if (u === "SOLD" || u === "BOOKED") return "Booked";
  if (u === "RESERVED" || s === "จองแล้ว") return "Reserved";
  if (u === "PENDING") return "Pending";
  if (u === "WAITING PAYMENT" || u === "WAITING" || s === "รอชำระเงิน") return "Waiting Payment";
  return null;
}

/**
 * แปลงสถานะแบบยืดหยุ่น: คำที่ไม่รู้จัก (รวมค่าว่าง) = "Available"
 * ใช้กับการนำเข้าไฟล์ ที่ช่องสถานะว่างหมายถึงห้องว่าง — ห้ามใช้กับ input จาก API ดู parseStatus()
 */
export function normalizeStatus(raw: unknown): RoomStatus {
  return parseStatus(raw) ?? "Available";
}

/**
 * แปลงข้อมูลดิบ (จาก Google Sheet / CSV / JSON) ให้เป็นรูปแบบมาตรฐาน
 * ตรรกะเดียวกับ fetchRooms() ฝั่ง client เดิม เพื่อให้ตรวจจับโครงการ/ตึก/ชั้นได้เหมือนกัน
 */
export function normalizeImportRow(item: Record<string, unknown>) {
  // ชื่อคอลัมน์จาก CSV อาจมีช่องว่างหน้า/หลัง (เช่น "Customer ") จึงเทียบแบบตัดช่องว่างและไม่สนตัวพิมพ์
  const normalizedItem: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) normalizedItem[k.trim().toLowerCase()] = v;
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const v = normalizedItem[k.trim().toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
    return "";
  };

  const roomCode = String(get("Room", "room", "Unit", "unit")).trim().toUpperCase();
  let buildingCode = String(get("Building", "building")).trim().toUpperCase();
  const { name: rawProject, inactive } = canonicalProjectName(get("Project", "project", "A"));
  const p = rawProject.toUpperCase();
  if (buildingCode.startsWith("BUILDING ")) buildingCode = buildingCode.replace("BUILDING ", "").trim();
  const roomPrefix = roomCode.charAt(0);

  const isLumina = p.includes("LUMINA") || buildingCode.includes("LUMINA") || roomCode.startsWith("PLOT") || (roomCode.startsWith("L") && !roomCode.startsWith("LOV"));
  const isOlympus = p.includes("OLYMPUS") || p.includes("OPL") || ["APOLLO", "BARCELON", "BARCELONA", "CORSICA", "DELOS", "EDEN", "FLORENCE"].some((b) => buildingCode.includes(b) || roomCode.includes(b)) || ["APL", "BCN", "CSC", "DLS", "EDN", "FLR"].some((x) => roomCode.startsWith(x));
  const isHarmonia = p.includes("HARMONIA") || p.includes("HAR") || ["APUS", "BELLA", "CASTRO", "DIAMOND"].some((b) => buildingCode.includes(b) || roomCode.includes(b)) || ["APU", "BEL", "CAS", "DIA"].some((x) => roomCode.startsWith(x));
  const isCgt = p.includes("CITY GARDEN TOWER") || (p.includes("TOWER") && !p.includes("HARMONIA")) || p.includes("CGT") || roomCode.startsWith("TWW");
  const isCgp = p.includes("CITY GARDEN PATTAYA") || p === "CGP" || roomCode.startsWith("CGP");
  const isCgpr = p.includes("PRATUMNAK") || p.includes("CGPR") || roomCode.startsWith("PTN");
  const isPov = p.includes("PARADISE") || p.includes("POV") || roomCode.startsWith("POV");
  const isTcp = p.includes("CLOUD") || p.includes("TCP") || p.includes("TCD") || roomCode.startsWith("TCD");
  const isCgtr = p.includes("TROPICANA") || p.includes("CGTR") || roomCode.startsWith("TPN");
  const isLoveit = !isLumina && !isOlympus && !isHarmonia && !isCgt && !isCgp && !isCgpr && !isPov && !isTcp && !isCgtr &&
    (p.includes("LOVEIT") || p.includes("LOVE IT") || ["A", "B", "C", "D"].includes(buildingCode) || ["A", "B", "C", "D"].includes(roomPrefix) || !p);

  let project = rawProject;
  let floor = String(get("Floor", "floor")).trim();
  const floorFromCode = () => {
    if (!floor || isNaN(Number(floor))) {
      const m = roomCode.match(/(\d{3,4})/);
      if (m) floor = m[1].slice(0, -2);
    }
  };

  if (isLumina) { project = "Project LUMINA"; buildingCode = "LUMINA"; if (!floor) floor = "1"; }
  else if (isOlympus) {
    project = "OLYMPUS";
    const map: [string, string][] = [["APOLLO", "APL"], ["BARCELON", "BCN"], ["CORSICA", "CSC"], ["DELOS", "DLS"], ["EDEN", "EDN"], ["FLORENCE", "FLR"]];
    const hit = map.find(([n, c]) => buildingCode.includes(n) || roomCode.includes(n) || roomCode.startsWith(c));
    buildingCode = hit ? hit[0] : buildingCode || "OLYMPUS";
    floorFromCode();
  } else if (isHarmonia) {
    project = "HARMONIA";
    const map: [string, string][] = [["APUS", "APU"], ["BELLA", "BEL"], ["CASTRO", "CAS"], ["DIAMOND", "DIA"]];
    const hit = map.find(([n, c]) => buildingCode.includes(n) || roomCode.includes(n) || roomCode.startsWith(c));
    buildingCode = hit ? hit[0] : buildingCode || "HARMONIA";
    floorFromCode();
  } else if (isCgt) { project = "CITY GARDEN TOWER"; buildingCode = "TOWER"; floorFromCode(); }
  else if (isCgp) {
    project = "CITY GARDEN PATTAYA";
    const m = roomCode.match(/CGP\s*([A-D])?(\d{3,4})/);
    if (m) { if (m[1]) buildingCode = m[1]; if (!floor) floor = m[2].slice(0, -2); }
  } else if (isCgpr) { project = "CITY GARDEN PRATUMNAK"; buildingCode = "B"; floorFromCode(); }
  else if (isPov) { project = "PARADISE OCEAN VIEW"; buildingCode = "POV"; floorFromCode(); }
  else if (isTcp) { project = "THE CLOUD PATTAYA"; buildingCode = "THE CLOUD"; floorFromCode(); }
  else if (isCgtr) { project = "CITY GARDEN TROPICANA"; buildingCode = "TROPICANA"; floorFromCode(); }
  else if (p.includes("MARINA")) { floorFromCode(); } // 927 → ชั้น 9, 1004 → ชั้น 10 (ไม่มีตึกย่อย)
  else if (isLoveit) {
    project = "Project LOVEIT";
    if (["A", "B", "C", "D"].includes(roomPrefix)) buildingCode = roomPrefix;
    const m = roomCode.match(/^([A-D])(\d{1,2})(\d{2})$/);
    if (m) floor = m[2];
  }

  const priceTC = parseNum(get("PriceTC", "Price TC", "priceTC", "price_tc", "TC"));
  const priceFQ = parseNum(get("PriceFQ", "Price FQ", "priceFQ", "price_fq", "FQ"));
  const priceTQ = parseNum(get("PriceTQ", "Price TQ", "priceTQ", "price_tq", "TQ"));
  const price = parseNum(get("Price", "price")) || priceTC || priceFQ || priceTQ || 0;
  const size = String(get("Size", "size"));
  const sizeValue = parseNum(size) || parseNum(get("SizeValue", "sizeValue", "size_value")) || 0;

  const bookingTimeRaw = String(get("BookingTime", "bookingTime", "booking_time"));
  const lastUpdateRaw = String(get("LastUpdate", "lastUpdate", "last_update", "timestamp"));

  return {
    project,
    building: buildingCode || (roomPrefix.match(/[A-D]/) ? roomPrefix : ""),
    floor,
    room: roomCode,
    status: normalizeStatus(get("Status", "status")),
    size,
    sizeValue,
    view: String(get("View", "view")),
    price,
    priceTC: priceTC || price,
    priceFQ: priceFQ || price,
    priceTQ: priceTQ || price,
    type: String(get("Type", "type")),
    quota: String(get("Quota", "quota")).toUpperCase(),
    payment: String(get("Payment", "payment")),
    customer: String(get("Customer", "customer", "Customer Name")),
    mobile: String(get("Mobile", "mobile")),
    sale: String(get("Sale", "sale", "Sale Name")),
    agency: String(get("Agency", "agency", "Agency Name")),
    note: (() => {
      const note = String(get("Note", "note")).trim();
      if (!inactive || note.toUpperCase().includes(INACTIVE_NOTE)) return note;
      return note ? `${note} | ${INACTIVE_NOTE}` : INACTIVE_NOTE;
    })(),
    bookingId: String(get("BookingID", "Booking ID", "bookingId", "booking_id")),
    direction: String(get("Direction", "direction", "Facing", "ทิศ")),
    imageUrl: String(get("ImageUrl", "Image", "image", "Room Image", "room_image", "Image URL")).slice(0, 2000),
    bookingTime: bookingTimeRaw && !isNaN(new Date(bookingTimeRaw).getTime()) ? new Date(bookingTimeRaw) : null,
    lastUpdate: lastUpdateRaw && !isNaN(new Date(lastUpdateRaw).getTime()) ? new Date(lastUpdateRaw) : new Date(),
  };
}


/** คอลัมน์ในไฟล์/ฟอร์ม → ฟิลด์ในฐานข้อมูล (ใช้ตัดสินว่าแถวนั้น "ระบุ" ฟิลด์ไหนมาบ้าง) */
const FIELD_ALIASES: Record<string, string[]> = {
  building: ["building"],
  floor: ["floor"],
  status: ["status"],
  size: ["size", "sizevalue", "size_value"],
  view: ["view"],
  price: ["price"],
  priceTC: ["pricetc", "price tc", "price_tc", "tc"],
  priceFQ: ["pricefq", "price fq", "price_fq", "fq"],
  priceTQ: ["pricetq", "price tq", "price_tq", "tq"],
  type: ["type"],
  quota: ["quota"],
  payment: ["payment"],
  customer: ["customer", "customer name"],
  mobile: ["mobile"],
  sale: ["sale", "sale name"],
  agency: ["agency", "agency name"],
  note: ["note"],
  bookingId: ["bookingid", "booking id", "booking_id"],
  bookingTime: ["bookingtime", "booking time", "booking_time"],
  direction: ["direction", "facing", "ทิศ"],
  imageUrl: ["imageurl", "image", "room image", "room_image", "image url"],
};

/** ฟิลด์ตัวเลข — ช่องว่างในไฟล์นำเข้าแปลว่า "ไม่มีข้อมูล" ไม่ใช่ "ตั้งเป็น 0" */
const NUMERIC_FIELDS = new Set(["size", "price", "priceTC", "priceFQ", "priceTQ"]);

/**
 * ฟิลด์ที่แถวดิบระบุมา (มีคอลัมน์นั้นอยู่) — ใช้ทำ partial update ตอน import/แก้ไข
 *
 * @param opts.blankNumberMeansMissing
 *   ไฟล์นำเข้าที่มีหลายโครงการ/หลายห้องมักมีคอลัมน์เดียวกันทุกแถว แต่บางห้องไม่มีข้อมูล
 *   ถ้าถือว่าช่องว่างคือค่าที่ระบุมา parseNum("") จะได้ 0 แล้วเขียนทับราคาเดิมเป็นศูนย์
 *   โหมดนี้จึงข้ามฟิลด์ตัวเลขที่ทุกคอลัมน์ของมันว่างในแถวนั้น — ใช้กับการนำเข้าไฟล์เท่านั้น
 *   ส่วนการแก้ทีละห้องผ่าน PATCH ไม่เปิดโหมดนี้ เพราะช่องว่างที่นั่นอาจแปลว่าตั้งใจล้างค่า
 */
export function providedFields(
  item: Record<string, unknown>,
  opts: { blankNumberMeansMissing?: boolean } = {},
): Set<string> {
  const byKey = new Map<string, unknown>();
  for (const [k, v] of Object.entries(item)) byKey.set(k.trim().toLowerCase(), v);
  const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === "";

  const out = new Set<string>();
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    const present = aliases.filter((a) => byKey.has(a));
    if (!present.length) continue;
    if (opts.blankNumberMeansMissing && NUMERIC_FIELDS.has(field) && present.every((a) => blank(byKey.get(a)))) continue;
    out.add(field);
  }
  if (out.has("size")) out.add("sizeValue");
  // ราคาหลักคำนวณจากราคาโควตา ถ้ามีราคาโควตาให้ปรับ price ด้วย
  if (out.has("priceTC") || out.has("priceFQ") || out.has("priceTQ")) out.add("price");
  return out;
}

/** เลือกเฉพาะฟิลด์ที่ระบุมา (บวกฟิลด์ระบุตัวตนของห้องที่ต้องอัปเดตเสมอ) */
export function pickProvided<T extends Record<string, unknown>>(data: T, provided: Set<string>, always: string[] = []): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(data)) {
    if (provided.has(k) || always.includes(k)) (out as Record<string, unknown>)[k] = data[k];
  }
  return out;
}

/** โครงการ LOVEIT (ตึก A–D) ที่ต้องคุมโควตาต่างชาติ 49% ตามพื้นที่ */
export function isQuotaControlled(project: string, building: string): boolean {
  const p = project.toUpperCase();
  const b = building.toUpperCase();
  return p.includes("LOVEIT") || p.includes("LOVE IT") || ["A", "B", "C", "D"].includes(b);
}

export const FQ_LIMIT_PERCENT = 49;

/**
 * รหัสห้องต้องไม่ซ้ำกันภายในโครงการ (unique = project + room; ระบบทั้งฝั่งเว็บ/การจองอ้างอิงห้องด้วยรหัส)
 * ไฟล์ของโครงการที่มีหลายตึกมักใช้เลขห้องซ้ำกันทุกตึก (APOLLO 101, BARCELON 101 …) → ถ้าพบเลขซ้ำข้ามตึก
 * ให้เติมรหัสตึกนำหน้าให้ทุกห้องของโครงการนั้น (A101, B101 …) เพื่อไม่ให้ห้องทับกันตอนนำเข้า
 *   - prefix ใช้ code ของตึกจาก Project Management ถ้ามี ไม่มีก็ใช้ตัวอักษรนำหน้าชื่อตึก (เพิ่มจำนวนตัวอักษรจนไม่ซ้ำกับตึกอื่นในไฟล์)
 *   - ห้องที่ขึ้นต้นด้วย prefix อยู่แล้ว (A101) ไม่เติมซ้ำ
 */
export interface RoomCodeRow { project: string; building: string; room: string }
export interface DisambiguateResult<T extends RoomCodeRow> {
  rows: T[];
  renamed: { project: string; building: string; from: string; to: string }[];
  prefixes: Record<string, Record<string, string>>; // project → building → prefix
}
export function disambiguateRoomCodes<T extends RoomCodeRow>(rows: T[], buildingCodes: { projectName: string; name: string; code: string }[] = []): DisambiguateResult<T> {
  const codeMap = new Map<string, string>();
  for (const b of buildingCodes) if (b.code?.trim()) codeMap.set(`${b.projectName.trim().toLowerCase()}::${b.name.trim().toLowerCase()}`, b.code.trim().toUpperCase());
  const byProject = new Map<string, T[]>();
  for (const r of rows) byProject.set(r.project, [...(byProject.get(r.project) || []), r]);
  const renamed: DisambiguateResult<T>["renamed"] = [];
  const prefixes: Record<string, Record<string, string>> = {};
  const out = new Map<T, T>();
  for (const [project, list] of byProject) {
    // มีเลขห้องเดียวกันในตึกต่างกันไหม
    const buildingsOfRoom = new Map<string, Set<string>>();
    for (const r of list) {
      const b = r.building.trim().toUpperCase();
      if (!b || !r.room) continue;
      buildingsOfRoom.set(r.room, (buildingsOfRoom.get(r.room) || new Set()).add(b));
    }
    const collides = [...buildingsOfRoom.values()].some((s) => s.size > 1);
    if (!collides) continue;
    const buildings = [...new Set(list.map((r) => r.building.trim()).filter(Boolean))];
    const prefixOf = new Map<string, string>();
    const used = new Set<string>();
    for (const b of buildings) {
      const configured = codeMap.get(`${project.trim().toLowerCase()}::${b.toLowerCase()}`);
      let p = configured || "";
      if (!p || used.has(p)) {
        const letters = b.toUpperCase().replace(/^BUILDING\s+/, "").replace(/[^A-Z0-9]/g, "") || "X";
        for (let n = 1; n <= letters.length; n++) { p = letters.slice(0, n); if (!used.has(p)) break; }
        while (used.has(p)) p += "X";
      }
      used.add(p);
      prefixOf.set(b, p);
    }
    prefixes[project] = Object.fromEntries(prefixOf);
    for (const r of list) {
      const p = prefixOf.get(r.building.trim());
      if (!p || !r.room) continue;
      const room = r.room.toUpperCase();
      if (room.startsWith(p) && /^[0-9]/.test(room.slice(p.length))) continue; // มี prefix แล้ว
      if (!/^[0-9]/.test(room)) continue; // รหัสมีตัวอักษรนำหน้าแบบอื่นอยู่แล้ว (เช่น APL101) ไม่ยุ่ง
      const to = `${p}${room}`;
      renamed.push({ project, building: r.building, from: r.room, to });
      out.set(r, { ...r, room: to });
    }
  }
  return { rows: rows.map((r) => out.get(r) ?? r), renamed, prefixes };
}


/**
 * วางแผนย่อรหัสห้องให้สั้นลง: ห้องที่ขึ้นต้นด้วยชื่ออาคารเต็ม (APOLLO323) → รหัสสั้น (A323)
 * ใช้เมื่อรหัสห้องถูกสร้างด้วยรหัสอาคารยาว แล้วอยากให้เหลือตัวอักษรเดียวเหมือนโครงการอื่น
 *
 * @param rooms      ห้องของโครงการเดียว (project, building, room)
 * @param prefixMap  กำหนดรหัสใหม่เองรายอาคาร เช่น { APOLLO: "A" } — ไม่ระบุจะคำนวณตัวอักษรสั้นสุดที่ไม่ซ้ำให้
 * @returns renames (รหัสเก่า → ใหม่), conflicts (รหัสใหม่ชนกับห้องที่มีอยู่), prefixes (อาคาร → รหัสที่ใช้)
 */
export interface RenumberPlan {
  renames: { id?: string; building: string; from: string; to: string }[];
  conflicts: { building: string; from: string; to: string; reason: string }[];
  prefixes: Record<string, string>;
  unchanged: number;
}
export function planShortRoomCodes<T extends { id?: string; project: string; building: string; room: string }>(
  rooms: T[],
  prefixMap: Record<string, string> = {},
): RenumberPlan {
  const buildings = [...new Set(rooms.map((r) => r.building.trim()).filter(Boolean))].sort();
  const prefixes: Record<string, string> = {};
  const used = new Set<string>();
  for (const b of buildings) {
    const given = (prefixMap[b] ?? prefixMap[b.toUpperCase()] ?? "").trim().toUpperCase();
    let p = given;
    if (!p) {
      const letters = b.toUpperCase().replace(/^BUILDING\s+/, "").replace(/[^A-Z0-9]/g, "") || "X";
      for (let n = 1; n <= letters.length; n++) { p = letters.slice(0, n); if (!used.has(p)) break; }
      while (used.has(p)) p += "X";
    }
    if (used.has(p)) throw new Error(`Prefix "${p}" is used by more than one building (${b})`);
    used.add(p);
    prefixes[b] = p;
  }

  const existing = new Set(rooms.map((r) => r.room.trim().toUpperCase()));
  const claimed = new Set<string>();
  const renames: RenumberPlan["renames"] = [];
  const conflicts: RenumberPlan["conflicts"] = [];
  let unchanged = 0;

  for (const r of rooms) {
    const building = r.building.trim();
    const from = r.room.trim();
    const target = prefixes[building];
    if (!target || !from) { unchanged++; continue; }
    const upper = from.toUpperCase();
    // ตัดตัวอักษรนำหน้าทั้งหมดออกแล้วใส่รหัสสั้นแทน ("APOLLO323" → "323" → "A323")
    const digits = upper.replace(/^[A-Z]+/, "");
    if (!digits || !/^[0-9]/.test(digits)) { unchanged++; continue; } // รหัสที่ไม่ได้ขึ้นต้นด้วยตัวอักษร+ตัวเลข ไม่แตะ
    const to = `${target}${digits}`;
    if (to === upper) { unchanged++; continue; }
    if (claimed.has(to)) { conflicts.push({ building, from, to, reason: "another room in this run already takes that code" }); continue; }
    if (existing.has(to) && to !== upper) { conflicts.push({ building, from, to, reason: "a different room already uses that code" }); continue; }
    claimed.add(to);
    renames.push({ id: r.id, building, from, to });
  }
  return { renames, conflicts, prefixes, unchanged };
}
