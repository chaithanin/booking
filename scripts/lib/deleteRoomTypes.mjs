/**
 * เลือกแบบห้องที่ลบได้อย่างปลอดภัย
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ — ตัว CLI อยู่ที่ scripts/delete-room-types.mjs
 *
 * ปลายทาง DELETE /api/admin/room-types/:id ลบทิ้งทันทีโดยไม่ตรวจอะไรเลย
 * ถ้าลบแบบที่ยังมีห้องผูกอยู่ ห้องพวกนั้นจะหลุดจากแม่แบบ ไปโผล่เป็น
 * "ประเภทที่ยังไม่มีแม่แบบ" และหน้าจองจะไม่มีขนาด/ราคา/รูปมาตรฐานให้แสดง
 * ด่านทั้งหมดจึงอยู่ที่ฝั่งนี้ และ **ไม่มีตัวเลือก force โดยตั้งใจ**
 */

/** ชื่อแบบห้องแบบเทียบได้ — ช่องว่างซ้ำและตัวพิมพ์ไม่ทำให้จับคู่พลาด */
export const comparableName = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** แบบห้องที่ชื่อนี้ถูกอ้างอยู่ในช่อง "รวมแบบห้อง" ของแบบอื่น */
export function referencedBy(name, types) {
  const want = comparableName(name);
  const out = [];
  for (const t of Array.isArray(types) ? types : []) {
    if (comparableName(t?.name) === want) continue;
    const parts = String(t?.combinesTypes ?? "").split("+").map(comparableName).filter(Boolean);
    if (parts.includes(want)) out.push(t.name);
  }
  return out;
}

/**
 * วางแผนการลบ
 *
 * @param types  แบบห้องจากระบบ ({ id, name, units, combinesTypes })
 * @param names  ชื่อที่จะลบ — ไม่ใส่ = ไม่เลือกอะไรเลย ไม่ใช่เลือกทั้งหมด
 * @returns { remove, blocked, notFound }
 */
export function planTypeDeletion(types, names) {
  const list = Array.isArray(types) ? types : [];
  const wanted = (Array.isArray(names) ? names : []).map(comparableName).filter(Boolean);
  const out = { remove: [], blocked: [], notFound: [] };
  if (!wanted.length) return out;

  for (const want of wanted) {
    const hit = list.find((t) => comparableName(t?.name) === want);
    if (!hit) { out.notFound.push(want); continue; }

    const units = Number(hit.units ?? 0);
    if (units > 0) { out.blocked.push({ type: hit, reason: `ยังมีห้องใช้แบบนี้อยู่ ${units} ห้อง` }); continue; }

    const refs = referencedBy(hit.name, list);
    if (refs.length) { out.blocked.push({ type: hit, reason: `ถูกอ้างในช่องรวมแบบห้องของ ${refs.join(" · ")}` }); continue; }

    out.remove.push(hit);
  }
  return out;
}
