/**
 * สรุป "แบบห้อง" (RoomType) ของโครงการจากห้องจริงในฐานข้อมูล
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ (ไม่ยิง network) เพื่อเขียนเทสได้ — ตัว CLI อยู่ที่ scripts/create-room-types.mjs
 *
 * กติกา: **ไม่เดาค่าที่ข้อมูลไม่ได้บอก**
 *   - sqm / ราคา มาจากห้องจริง (ใช้ค่าที่พบบ่อยสุด ไม่ใช่ค่าเฉลี่ย เพราะค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง)
 *   - จำนวนห้องนอน ถอดจากชื่อประเภทเท่าที่ถอดได้ ชื่อที่ถอดไม่ได้คืน null ให้ผู้ดูแลระบบกรอกเอง
 *   - จำนวนห้องน้ำ **ไม่มีในฐานข้อมูลเลย** จึงเป็น null ทุกแบบ ไม่เดาจากจำนวนห้องนอน
 */

/** ประเภทห้องที่ไม่ใช่ห้องขาย — ไม่ต้องสร้างเป็นแบบห้อง */
export const isNonSellableType = (type) => {
  const t = String(type ?? "").trim().toLowerCase();
  return t === "lobby" || t === "robby";
};

/**
 * ถอดจำนวนห้องนอนจากชื่อประเภท — คืน null เมื่อถอดไม่ได้ (ไม่เดาเป็น 0)
 * ใช้เกณฑ์เดียวกับที่หน้าเว็บใช้เลือกรูปแปลนและคิดค่าจอง เพื่อให้ทุกที่ตัดสินเหมือนกัน
 */
export function bedroomsFromName(name) {
  const t = String(name ?? "").toUpperCase().replace(/\s+/g, "");
  if (!t) return null;
  if (/STUDIO|^STD|สตูดิโอ/.test(t)) return 0;
  if (/3BED|3BR|THREEBED|3ห้องนอน|^3(B|BD|RM)/.test(t)) return 3;
  if (/2BED|2BR|TWOBED|2ห้องนอน|^2(B|BD|RM)/.test(t)) return 2;
  if (/1BED|1BR|ONEBED|1ห้องนอน|^1(B|BD|RM)/.test(t)) return 1;
  return null;
}

/** ค่าที่พบบ่อยที่สุด (เสมอกันเลือกค่าน้อยกว่า เพื่อให้ผลเหมือนกันทุกครั้งที่รัน) */
export function mode(values) {
  const nums = values.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  const count = new Map();
  for (const n of nums) count.set(n, (count.get(n) ?? 0) + 1);
  let best = null;
  let bestN = -1;
  for (const [v, n] of [...count].sort((a, b) => a[0] - b[0])) {
    if (n > bestN) { best = v; bestN = n; }
  }
  return best;
}

const range = (values) => {
  const nums = values.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  return nums.length ? { min: nums[0], max: nums[nums.length - 1], n: nums.length } : null;
};

/**
 * จัดกลุ่มห้องเป็นแบบห้อง
 * @param rooms ห้องรูปแบบ ClientRoom ({ Type, SizeValue, PriceTC, Room, ... })
 * @returns { types: [...], skipped: { nonSellable, noType } }
 */
export function planRoomTypes(rooms) {
  const groups = new Map();
  let nonSellable = 0;
  let noType = 0;

  for (const r of Array.isArray(rooms) ? rooms : []) {
    const name = String(r?.Type ?? "").trim();
    if (!name) { noType++; continue; }
    if (isNonSellableType(name)) { nonSellable++; continue; }
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(r);
  }

  const types = [...groups.entries()]
    .map(([name, list]) => {
      const sizes = list.map((r) => r.SizeValue ?? r.Size);
      const prices = list.map((r) => r.PriceTC ?? r.Price);
      return {
        name,
        rooms: list.length,
        sqm: mode(sizes),
        sqmRange: range(sizes),
        standardPrice: mode(prices),
        priceRange: range(prices),
        bedrooms: bedroomsFromName(name),
        // ฐานข้อมูลไม่มีข้อมูลห้องน้ำ — ปล่อยให้ผู้ดูแลระบบกรอกเอง ไม่เดาจากจำนวนห้องนอน
        bathrooms: null,
        missingSize: sizes.filter((s) => !(Number(s) > 0)).length,
        missingPrice: prices.filter((p) => !(Number(p) > 0)).length,
      };
    })
    // เรียงตามจำนวนห้องมากไปน้อย เพื่อให้แบบหลักของโครงการขึ้นก่อนใน Project Management
    .sort((a, b) => b.rooms - a.rooms || a.name.localeCompare(b.name));

  return { types, skipped: { nonSellable, noType } };
}

/** แปลงผลสรุปเป็น body ของ POST /api/admin/projects/:id/room-types (ค่าที่ไม่รู้ส่ง 0 ตาม default ของ API) */
export function toRoomTypeBody(t, sortOrder) {
  return {
    name: t.name,
    sqm: t.sqm ?? 0,
    bedrooms: t.bedrooms ?? 0,
    bathrooms: t.bathrooms ?? 0,
    standardPrice: t.standardPrice ?? 0,
    description: "",
    sortOrder,
  };
}
