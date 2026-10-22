/**
 * ค้นหาห้องและกรองตามจำนวนห้องนอน
 *
 * ทำไมต้องมีไฟล์นี้: เดิมทั้งช่องค้นหาและตัวกรอง Studio / 1 Bedroom / 2 Bedroom
 * ตัดสินจากตัวอักษรในชื่อแบบห้อง (Room.type) ตรงๆ เช่น type.includes("studio")
 * ซึ่งใช้ได้ตอนที่ LOVEIT เก็บชื่อแบบห้องเป็น "Studio" / "1 Bedroom" / "2 Bedroom"
 *
 * พอเปลี่ยนชื่อแบบห้องเป็นชื่อตามแผ่น ROOM LAYOUT PLAN ("A · TYPE 009" ทั้ง 42 แบบ)
 * ชื่อก็ไม่มีคำว่า studio/bed อยู่แล้ว ตัวกรองจึงไม่เหลือห้องเลย และค้นคำว่า studio ก็ไม่เจอ
 * ที่นี่จึงดูจาก "จำนวนห้องนอนของแม่แบบ" เป็นหลัก โดยยังอ่านจากชื่อก่อนเพื่อไม่ให้โครงการอื่นเปลี่ยนพฤติกรรม
 */

/** ห้องเท่าที่การค้นหาต้องใช้ — รับได้ทั้ง Room ของหน้าจองและข้อมูลดิบ */
export interface SearchableRoom {
  Room?: string;
  Building?: string;
  Project?: string;
  Type?: string;
  /** จำนวนห้องนอนของแม่แบบ — เซิร์ฟเวอร์แนบมาให้จาก RoomType.bedrooms */
  Bedrooms?: number;
}

/**
 * ทำให้คำค้นกับข้อมูลห้องเทียบกันได้
 * ตัดช่องว่าง แล้วยุบคำเรียกห้องนอนทุกแบบให้เหลือ "<เลข>bed" — 1 Bedroom / 1BD / 1 BR / 1 ห้องนอน → 1bed
 */
export function normalizeSearch(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/สตูดิโอ/g, "studio")
    .replace(/(\d)(?:bedrooms?|beds?|bds?|brs?|ห้องนอน)/g, "$1bed");
}

/**
 * จำนวนห้องนอนของห้องนี้ — null เมื่อไม่รู้ (0 = สตูดิโอ)
 *
 * อ่านจากชื่อแบบห้องก่อนเสมอ เพราะโครงการที่ยังตั้งชื่อว่า "Studio" / "2 Bedroom" ต้องได้ผลเดิมเป๊ะ
 * ชื่อที่ไม่บอกอะไร (เช่น "A · TYPE 009") จึงค่อยตกไปใช้ค่าที่แนบมากับห้อง
 */
export function bedroomsOf(room: SearchableRoom | undefined | null): number | null {
  const name = normalizeSearch(room?.Type);
  if (name.includes("studio")) return 0;
  const m = /(\d+)bed/.exec(name);
  if (m) return Number(m[1]);
  const n = Number(room?.Bedrooms);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

/** ค่าที่ตัวกรองชนิดห้องด้านบนส่งมา */
export const BEDROOM_FILTERS: Record<string, number> = { Studio: 0, "1 Bed": 1, "2 Beds": 2 };

/** ห้องนี้ผ่านตัวกรองชนิดห้องไหม — ห้องที่ไม่รู้จำนวนห้องนอนถือว่าไม่ผ่าน (ไม่เดาให้) */
export function matchesBedroomFilter(room: SearchableRoom, filter: string): boolean {
  if (!filter || filter === "All") return true;
  const want = BEDROOM_FILTERS[filter];
  if (want === undefined) return true;
  return bedroomsOf(room) === want;
}

/** ตึกที่ตัดคำว่า BUILDING ออก เพื่อให้ "A819" หาเจอแม้ฐานข้อมูลเก็บห้องเป็น "819" ในตึก "Building A" */
const buildingKey = (room: SearchableRoom) => normalizeSearch(room?.Building).replace(/^building/, "");

/** ข้อความทั้งหมดที่ใช้หาห้องนี้เจอ ต่อกันด้วย | เพื่อไม่ให้คำค้นคร่อมสองช่อง */
export function searchTextOf(room: SearchableRoom): string {
  const code = normalizeSearch(room?.Room);
  const bed = bedroomsOf(room);
  const bedWord = bed === null ? "" : bed === 0 ? "studio" : `${bed}bed`;
  return [code, `${buildingKey(room)}${code}`, normalizeSearch(room?.Type), normalizeSearch(room?.Project), bedWord]
    .filter(Boolean)
    .join("|");
}

/** รหัสห้อง เช่น 819 · A819 · AB1203 — ใช้ตัดสินว่าคำค้นที่มีหลายคำคือ "หลายห้อง" หรือ "วลีเดียว" */
const UNIT_CODE = /^[a-z]{0,3}\d{2,}$/;

export function searchTerms(query: string): string[] {
  return String(query ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(normalizeSearch)
    .filter(Boolean);
}

/**
 * กรองห้องตามคำค้น
 *
 * พิมพ์รหัสห้องหลายห้องคั่นด้วยช่องว่างหรือจุลภาค ("A819 A820") = เอาทุกห้องที่ตรงสักห้อง
 * คำค้นอย่างอื่นถือเป็นวลีเดียว ("1 bed" = 1bed) ไม่งั้นคำว่า "1" จะลากทุกห้องมาด้วย
 */
export function filterRoomsBySearch<T extends SearchableRoom>(rooms: T[], query: string): T[] {
  const whole = normalizeSearch(query);
  if (!whole) return rooms;
  const terms = searchTerms(query);
  const manyUnits = terms.length > 1 && terms.every((t) => UNIT_CODE.test(t));
  return rooms.filter((room) => {
    const text = searchTextOf(room);
    return manyUnits ? terms.some((t) => text.includes(t)) : text.includes(whole);
  });
}
