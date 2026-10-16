/**
 * หาขนาดห้องที่ถูกต้องตามแผ่น ROOM LAYOUT PLAN เทียบกับขนาดที่เก็บอยู่ในระบบ
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ — ตัว CLI อยู่ที่ scripts/fix-room-sizes.mjs
 *
 * ขนาดห้องตึก C/D ในระบบเพี้ยนจากแผ่นจริง 1–4 ตร.ม. (เช่น C 37→38 · D 45→49 · D 76→56)
 * ลูกค้าจึงเห็นเลขผิดในหน้าจอง และการผูกห้องเข้ากับแบบห้องก็จับคู่ผิดตาม
 *
 * ลำดับที่ใช้ตัดสินขนาดที่ถูก — **ไม่เดาเมื่อไม่ชัด**
 *   1. รู้แบบห้องจากผัง (แผนที่เลขท้ายห้อง) → ใช้ขนาดของแบบนั้นเลย แม่นที่สุด
 *   2. ไม่รู้ → หาแบบที่ขนาดใกล้ที่สุดในตึกนั้น ถ้าใกล้ตัวเดียวและไม่เกินพิสัย → ใช้ตัวนั้น
 *   3. ใกล้เท่ากันหลายตัว หรือห่างเกินพิสัย → ไม่แก้ และรายงานออกมาให้คนตัดสิน
 */

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const suffixOf = (code) => String(code ?? "").trim().slice(-2).toUpperCase();

/**
 * ชั้นของห้องจากรหัส — A115 = ตึก A ชั้น 1 ตำแหน่ง 15
 * แผนที่ตำแหน่งอ่านมาจากผังชั้น 3 ซึ่งใช้ได้กับชั้น 3–8 เท่านั้น
 * ชั้น 1–2 ผังไม่เหมือนกัน ตำแหน่งเดียวกันอาจเป็นห้องคนละแบบ จึงต้องแยกออกมาเตือน
 * @returns {number|null} null เมื่ออ่านชั้นจากรหัสไม่ได้
 */
export function floorOf(code) {
  const m = /^[A-Za-z]*(\d+)\d{2}$/.exec(String(code ?? "").trim());
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** ชั้นที่แผนที่ตำแหน่ง (อ่านจากผังชั้น 3) ยังไม่ครอบคลุม */
export const PLAN_FROM_FLOOR = 3;
export const offPlanFloor = (code) => {
  const f = floorOf(code);
  return f !== null && f < PLAN_FROM_FLOOR;
};

/**
 * ขนาดที่ถูกต้องของห้องหนึ่งห้อง
 * @returns { sqm, reason, from } — sqm เป็น null เมื่อยังตัดสินไม่ได้
 */
export function correctSizeFor(room, types, opts = {}) {
  const tolerance = Math.max(0, Number(opts.tolerance ?? 4));
  const suffixMap = opts.suffixMap ?? null;
  const b = String(room?.Building ?? "").trim().toUpperCase();
  const current = Math.round(num(room?.SizeValue ?? room?.Size));
  const inBuilding = types.filter((t) => String(t.building).trim().toUpperCase() === b);
  if (!inBuilding.length) return { sqm: null, from: current, reason: `ไม่มีแบบห้องของตึก ${b}` };

  const named = suffixMap?.[b]?.[suffixOf(room?.Room)];
  if (named) {
    const hit = inBuilding.find((t) => String(t.type).trim().toLowerCase() === String(named).trim().toLowerCase());
    if (hit) return { sqm: Math.round(num(hit.sqm)), from: current, reason: `ผังระบุ ${named}`, byPlan: true };
    return { sqm: null, from: current, reason: `ผังระบุ "${named}" แต่ไม่มีแบบนี้ในตึก ${b}` };
  }

  if (!(current > 0)) return { sqm: null, from: current, reason: "ห้องยังไม่ได้กรอกขนาด" };

  // ขนาดที่เป็นไปได้ เรียงตามความห่างจากขนาดปัจจุบัน
  const sizes = [...new Set(inBuilding.map((t) => Math.round(num(t.sqm))))].filter((n) => n > 0);
  const scored = sizes.map((s) => ({ s, d: Math.abs(s - current) })).sort((x, y) => x.d - y.d);
  const best = scored[0];
  if (!best || best.d > tolerance) return { sqm: null, from: current, reason: `ไม่มีขนาดไหนในตึก ${b} ใกล้ ${current} พอ (ใกล้สุด ${best?.s ?? "—"})` };
  if (scored[1] && scored[1].d === best.d) return { sqm: null, from: current, reason: `${current} อยู่กึ่งกลางระหว่าง ${best.s} กับ ${scored[1].s} ชี้ชัดไม่ได้` };
  return { sqm: best.s, from: current, reason: best.d === 0 ? "ตรงอยู่แล้ว" : `ใกล้ ${best.s} ที่สุด (ต่าง ${best.d})` };
}

/**
 * วางแผนทั้งชุด
 * @returns { change, same, unsure } — change คือรายการที่จะเขียนลงไฟล์นำเข้า
 */
export function planSizeFix(rooms, types, opts = {}) {
  const out = { change: [], same: [], unsure: [] };
  for (const r of Array.isArray(rooms) ? rooms : []) {
    if (/^(lobby|robby)$/i.test(String(r?.Type ?? "").trim())) continue;
    const got = correctSizeFor(r, types, opts);
    if (got.sqm === null) { out.unsure.push({ room: r, ...got }); continue; }
    if (got.sqm === got.from) { out.same.push(r); continue; }
    // ผังสั่งให้เปลี่ยนขนาดกระโดดมาก = น่าจะกรอกผังผิด มากกว่าที่ขนาดเดิมจะเพี้ยนขนาดนั้น
    const bigJump = Math.abs(got.sqm - got.from) > Math.max(0, Number(opts.bigJump ?? 5));
    // แผนที่ตำแหน่งอ่านจากผังชั้น 3 ชั้น 1–2 ผังไม่เหมือนกัน จึงยังเชื่อไม่ได้เต็มร้อย
    const offPlan = !!got.byPlan && offPlanFloor(r?.Room);
    out.change.push({ room: r, from: got.from, to: got.sqm, reason: got.reason, byPlan: !!got.byPlan, bigJump, offPlan });
  }
  return out;
}

/** แปลงเป็น CSV สำหรับหน้า Import Units (โหมด Update — ส่งเฉพาะช่องที่จะแก้) */
export function toCsv(changes, project) {
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = ["Project,Room,Size"];
  for (const c of changes) lines.push([project, c.room.Room, c.to].map(esc).join(","));
  return lines.join("\n") + "\n";
}
