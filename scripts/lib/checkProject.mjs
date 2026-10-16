/**
 * ตรวจความครบถ้วนของข้อมูลโครงการเทียบกับแผ่น ROOM LAYOUT PLAN
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ — ตัว CLI อยู่ที่ scripts/check-loveit.mjs
 *
 * มีไว้เพราะรอบที่ผ่านมาเคยเชื่อว่า "นำเข้าไฟล์แล้ว" โดยไม่ได้อ่านกลับมาดู
 * ผลคือห้อง 120 ห้องยังเป็นขนาดเดิมอยู่หลายวันโดยไม่มีใครรู้
 * ทุกข้อในนี้จึงตรวจจากข้อมูลที่อ่านกลับมาจากระบบจริง ไม่ใช่จากผลของคำสั่งที่เพิ่งรัน
 */
import { planSizeFix, suffixOf } from "./fixSizes.mjs";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isLobby = (r) => /^(lobby|robby)$/i.test(String(r?.Type ?? "").trim());

/** ชื่อแบบห้องแบบเทียบได้ */
const key = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/**
 * ตรวจทุกข้อ แล้วคืนรายการปัญหา
 * @returns { checks: [{ name, ok, detail, items }], problems }
 */
export function checkProject({ rooms, types, planTypes, suffixMap }) {
  const roomList = (Array.isArray(rooms) ? rooms : []).filter((r) => !isLobby(r));
  const typeList = Array.isArray(types) ? types : [];
  const checks = [];
  const add = (name, ok, detail, items = []) => checks.push({ name, ok, detail, items });

  // 1. ขนาดห้องตรงแผ่น
  const sizePlan = planSizeFix(roomList, planTypes, { suffixMap });
  add(
    "ขนาดห้องตรงแผ่น",
    sizePlan.change.length === 0 && sizePlan.unsure.length === 0,
    `ตรง ${sizePlan.same.length} ห้อง · ยังไม่ตรง ${sizePlan.change.length} ห้อง · ชี้ชัดไม่ได้ ${sizePlan.unsure.length} ห้อง`,
    sizePlan.change.slice(0, 20).map((c) => `${c.room.Room} ${c.from} → ${c.to}`),
  );

  // 2. ทุกห้องผูกกับแบบห้องที่มีอยู่จริง
  const typeNames = new Set(typeList.map((t) => key(t.name)));
  const orphanRooms = roomList.filter((r) => !typeNames.has(key(r.Type)));
  add(
    "ห้องผูกกับแบบห้องที่มีอยู่จริง",
    orphanRooms.length === 0,
    `หลุดจากแม่แบบ ${orphanRooms.length} ห้อง`,
    [...new Set(orphanRooms.map((r) => `${r.Room} → "${String(r.Type ?? "").trim() || "(ว่าง)"}"`))].slice(0, 20),
  );

  // 3. ห้องแต่ละห้องผูกกับแบบที่ผังกำหนด (ไม่ใช่แค่มีแบบ แต่ต้องเป็นแบบที่ถูก)
  const wrongType = [];
  for (const r of roomList) {
    const b = String(r.Building ?? "").trim().toUpperCase();
    const want = suffixMap?.[b]?.[suffixOf(r.Room)];
    if (!want) continue;
    if (key(r.Type) !== key(`${b} · ${want}`)) wrongType.push(`${r.Room} เป็น "${r.Type}" แต่ผังว่า ${b} · ${want}`);
  }
  add("ห้องผูกตรงกับแบบที่ผังกำหนด", wrongType.length === 0, `ไม่ตรงผัง ${wrongType.length} ห้อง`, wrongType.slice(0, 20));

  // 4. แบบห้องมีข้อมูลครบ
  const planByName = new Map(planTypes.map((t) => [key(`${t.building} · ${t.type}`), t]));
  const badSize = [];
  const noPrice = [];
  const noBath = [];
  for (const t of typeList) {
    const p = planByName.get(key(t.name));
    if (p && Math.round(num(t.sqm)) !== Math.round(num(p.sqm))) badSize.push(`${t.name} ${num(t.sqm)} ≠ แผ่น ${p.sqm}`);
    if (!(num(t.standardPrice) > 0)) noPrice.push(t.name);
    if (!(num(t.bathrooms) > 0)) noBath.push(t.name);
  }
  add("ขนาดของแบบห้องตรงแผ่น", badSize.length === 0, `ไม่ตรง ${badSize.length} แบบ`, badSize.slice(0, 20));
  add("แบบห้องมีราคา", noPrice.length === 0, `ยังไม่มีราคา ${noPrice.length} แบบ`, noPrice.slice(0, 20));
  add("แบบห้องมีจำนวนห้องน้ำ", noBath.length === 0, `ยังไม่กรอก ${noBath.length} แบบ`, noBath.slice(0, 20));

  // 5. แบบห้องที่ไม่มีห้องไหนใช้ — ค้างอยู่เฉยๆ ทำให้หน้าจัดการรก และเลือกผิดได้
  const used = new Set(roomList.map((r) => key(r.Type)));
  const idle = typeList.filter((t) => !used.has(key(t.name))).map((t) => t.name);
  add("ทุกแบบห้องมีห้องใช้", idle.length === 0, `ไม่มีห้องใช้ ${idle.length} แบบ`, idle.slice(0, 20));

  // 6. รหัสห้องผิดรูป — ห้องผีจาก Generate units ด้วย prefix ผิด (A0101 แทน A101)
  const lengths = new Map();
  for (const r of roomList) {
    const b = String(r.Building ?? "").trim().toUpperCase();
    const len = String(r.Room ?? "").trim().length;
    if (!lengths.has(b)) lengths.set(b, new Map());
    const m = lengths.get(b);
    m.set(len, (m.get(len) ?? 0) + 1);
  }
  const odd = [];
  for (const [b, m] of lengths) {
    if (m.size < 2) continue;
    const common = [...m].sort((x, y) => y[1] - x[1])[0][0];
    for (const [len, n] of m) if (len !== common) odd.push(`ตึก ${b}: ${n} ห้องรหัสยาว ${len} ตัว (ส่วนใหญ่ยาว ${common})`);
  }
  add("รหัสห้องยาวเท่ากันทั้งตึก", odd.length === 0, `ผิดรูป ${odd.length} กลุ่ม`, odd);

  return { checks, problems: checks.filter((c) => !c.ok).length };
}
