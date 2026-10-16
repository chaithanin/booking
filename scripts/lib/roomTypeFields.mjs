/**
 * วางแผนแก้ช่องตัวเลขของ "แบบห้อง" (จำนวนห้องน้ำ / ห้องนอน) ให้ทั้งโครงการ
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ — ตัว CLI อยู่ที่ scripts/set-room-type-field.mjs
 *
 * แก้ที่ "แบบห้อง" อย่างเดียว ไม่แตะห้องจริงสักห้อง เพราะจำนวนห้องน้ำเป็นข้อมูลของแบบ
 * ไม่ใช่ของห้องแต่ละห้อง และห้องที่ขายไปแล้วไม่ควรถูกแตะด้วยเรื่องแบบนี้
 */

/**
 * "ไม่มีค่า" ต้องไม่กลายเป็นเลขศูนย์
 *
 * Number(null) และ Number("") ได้ 0 ทั้งคู่ ถ้าปล่อยผ่าน แบบห้องที่ยังไม่มีราคา
 * จะถูกมองว่า "ราคา 0 บาท" แล้วเขียนทับของจริงเป็นศูนย์ แทนที่จะข้ามไป
 */
const blank = (v) => v === null || v === undefined || (typeof v === "string" && !v.trim());

const toInt = (v) => {
  if (blank(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

/** ราคาเป็นบาทถ้วน ปัดแทนการตัดทิ้ง ไม่งั้น 2,627,118.9 กลายเป็น ...118 */
const toMoney = (v) => {
  if (blank(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

/** ช่องที่แก้ได้ และวิธีแปลงค่าของแต่ละช่อง */
export const EDITABLE_FIELDS = { bathrooms: toInt, bedrooms: toInt, standardPrice: toMoney };

/**
 * ราคาที่ห้องจริงใช้อยู่ — ตัวเลขชุดเดียวกับที่หน้า Matrix แสดง
 * API ส่งมาในช่อง actual ของแต่ละแบบ (ค่าที่พบบ่อยที่สุดของห้องในแบบนั้น ไม่ใช่ค่าเฉลี่ย)
 */
export const PRICE_SOURCES = ["price", "priceTC", "priceFQ", "priceTQ"];
export function actualPrice(type, source = "price") {
  if (!PRICE_SOURCES.includes(source)) throw new Error(`ดึงราคาได้จาก ${PRICE_SOURCES.join(" · ")} เท่านั้น ไม่ใช่ "${source}"`);
  return toMoney(type?.actual?.[source]);
}

/** ชื่อแบบห้องแบบเทียบได้ — ตัดช่องว่างซ้ำและตัวพิมพ์ออก ("a · type 001" = "A · TYPE 001") */
export const comparableName = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** ตึกจากชื่อแบบห้อง "A · TYPE 001" → "A" · ชื่อที่ไม่เข้ารูปคืน "" */
export function buildingOfType(name) {
  const m = /^([A-Za-z]+)\s*·/.exec(String(name ?? "").trim());
  return m ? m[1].toUpperCase() : "";
}

/**
 * วางแผนว่าจะแก้แบบห้องไหนเป็นเท่าไหร่
 *
 * @param types     แบบห้องที่ดึงมาจากระบบ ({ id, name, sqm, bedrooms, bathrooms })
 * @param field     ช่องที่จะแก้ — "bathrooms" หรือ "bedrooms"
 * @param opts.value      ค่าที่จะใส่ให้ทุกแบบ
 * @param opts.overrides  แก้เป็นรายแบบ { "C · TYPE 012": 2 } ชนะค่า value
 * @param opts.onlyBuilding  ทำเฉพาะตึกที่ระบุ (อาร์เรย์)
 * @param opts.fromActual ดึงค่าจากห้องจริงแทนการระบุเอง — ใส่ชื่อช่องราคา เช่น "price"
 * @returns { change, same, skipped, unknownOverrides }
 */
export function planFieldUpdate(types, field, opts = {}) {
  const cast = EDITABLE_FIELDS[field];
  if (!cast) throw new Error(`แก้ได้เฉพาะ ${Object.keys(EDITABLE_FIELDS).join(" · ")} ไม่ใช่ "${field}"`);
  const value = cast(opts.value);
  const onlyBuilding = (opts.onlyBuilding ?? []).map((b) => String(b).trim().toUpperCase()).filter(Boolean);
  const overrides = new Map(Object.entries(opts.overrides ?? {}).map(([k, v]) => [comparableName(k), cast(v)]));

  const out = { change: [], same: [], skipped: [], unknownOverrides: [] };
  const seen = new Set();

  for (const t of Array.isArray(types) ? types : []) {
    const name = String(t?.name ?? "").trim();
    if (!name) continue;
    const key = comparableName(name);
    seen.add(key);

    if (onlyBuilding.length && !onlyBuilding.includes(buildingOfType(name))) { out.skipped.push({ type: t, reason: "คนละตึก" }); continue; }

    // ระบุรายแบบชนะทุกอย่าง · ไม่งั้นดึงจากห้องจริงถ้าสั่งไว้ · ไม่งั้นใช้ค่ารวม
    const fromRooms = opts.fromActual ? actualPrice(t, opts.fromActual) : null;
    const want = overrides.has(key) ? overrides.get(key) : (opts.fromActual ? fromRooms : value);
    if (want === null) {
      out.skipped.push({ type: t, reason: opts.fromActual ? "ห้องในแบบนี้ยังไม่มีราคา จึงดึงมาไม่ได้" : "ไม่ได้ระบุค่าที่จะใส่" });
      continue;
    }
    if (want < 0) { out.skipped.push({ type: t, reason: `ค่าติดลบ (${want})` }); continue; }

    const from = toInt(t?.[field]) ?? 0;
    if (from === want) { out.same.push(t); continue; }
    out.change.push({ type: t, from, to: want, byOverride: overrides.has(key), fromRooms: !overrides.has(key) && !!opts.fromActual });
  }

  // ชื่อที่ระบุใน overrides แต่ไม่มีอยู่จริง = พิมพ์ชื่อผิด ต้องบอก ไม่ใช่เงียบ
  for (const k of overrides.keys()) if (!seen.has(k)) out.unknownOverrides.push(k);

  return out;
}
