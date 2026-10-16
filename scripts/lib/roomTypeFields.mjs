/**
 * วางแผนแก้ช่องตัวเลขของ "แบบห้อง" (จำนวนห้องน้ำ / ห้องนอน) ให้ทั้งโครงการ
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ — ตัว CLI อยู่ที่ scripts/set-room-type-field.mjs
 *
 * แก้ที่ "แบบห้อง" อย่างเดียว ไม่แตะห้องจริงสักห้อง เพราะจำนวนห้องน้ำเป็นข้อมูลของแบบ
 * ไม่ใช่ของห้องแต่ละห้อง และห้องที่ขายไปแล้วไม่ควรถูกแตะด้วยเรื่องแบบนี้
 */

const toInt = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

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
 * @returns { change, same, skipped, unknownOverrides }
 */
export function planFieldUpdate(types, field, opts = {}) {
  if (field !== "bathrooms" && field !== "bedrooms") throw new Error(`แก้ได้เฉพาะ bathrooms หรือ bedrooms ไม่ใช่ "${field}"`);
  const value = toInt(opts.value);
  const onlyBuilding = (opts.onlyBuilding ?? []).map((b) => String(b).trim().toUpperCase()).filter(Boolean);
  const overrides = new Map(Object.entries(opts.overrides ?? {}).map(([k, v]) => [comparableName(k), toInt(v)]));

  const out = { change: [], same: [], skipped: [], unknownOverrides: [] };
  const seen = new Set();

  for (const t of Array.isArray(types) ? types : []) {
    const name = String(t?.name ?? "").trim();
    if (!name) continue;
    const key = comparableName(name);
    seen.add(key);

    if (onlyBuilding.length && !onlyBuilding.includes(buildingOfType(name))) { out.skipped.push({ type: t, reason: "คนละตึก" }); continue; }

    const want = overrides.has(key) ? overrides.get(key) : value;
    if (want === null) { out.skipped.push({ type: t, reason: "ไม่ได้ระบุค่าที่จะใส่" }); continue; }
    if (want < 0) { out.skipped.push({ type: t, reason: `ค่าติดลบ (${want})` }); continue; }

    const from = toInt(t?.[field]) ?? 0;
    if (from === want) { out.same.push(t); continue; }
    out.change.push({ type: t, from, to: want, byOverride: overrides.has(key) });
  }

  // ชื่อที่ระบุใน overrides แต่ไม่มีอยู่จริง = พิมพ์ชื่อผิด ต้องบอก ไม่ใช่เงียบ
  for (const k of overrides.keys()) if (!seen.has(k)) out.unknownOverrides.push(k);

  return out;
}
