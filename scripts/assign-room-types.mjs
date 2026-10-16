#!/usr/bin/env node
/**
 * ผูกห้องจริงของ LOVEIT เข้ากับแบบห้อง 42 แบบ (A · TYPE 001 …) โดยดูจากตึก + ขนาด + จำนวนห้องนอน
 *
 *   # ดูแผนก่อน ไม่เขียนอะไร
 *   BOOKING_TOKEN=… SIZE_TOLERANCE=2 node scripts/assign-room-types.mjs
 *
 *   # เขียนจริง
 *   BOOKING_TOKEN=… SIZE_TOLERANCE=2 APPLY=1 CONFIRM="Project LOVEIT" node scripts/assign-room-types.mjs
 *
 * **แก้เฉพาะช่อง Type ของห้องเท่านั้น** ไม่แตะขนาด ราคา สถานะ หรือข้อมูลลูกค้า
 * ห้องที่ยังชี้ชัดไม่ได้ (ขนาดเดียวกันมีหลายแบบ) จะถูกข้ามและขึ้นรายการให้เห็น ไม่เดาให้
 *
 * ทำไปทำไม: รูปของแต่ละแบบจะได้ไปถึงห้องถูกตัว และหน้า Matrix จะแยกได้ถึงระดับ TYPE
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   DATA=path.json                   รายการแบบห้อง (ค่าเริ่มต้น scripts/data/loveit-room-types.json)
 *   SIZE_TOLERANCE=2                 ยอมให้ขนาดคลาดได้กี่ ตร.ม. (ตึก C/D ในระบบเพี้ยน 1–2)
 *   ONLY_BUILDING=C หรือ "C,D"        ทำเฉพาะตึกที่ระบุ
 *   SUFFIX_MAP=path.json             แผนที่ "เลขท้ายห้อง → TYPE" ที่กรอกจากผังชั้น (ชนะกติกาขนาด)
 *                                    ค่าเริ่มต้น scripts/data/loveit-unit-suffix-types.json ถ้ามีไฟล์อยู่
 *   WRITE_TEMPLATE=path.json         เขียนไฟล์เปล่าของแผนที่ข้างบน ให้เอาไปกรอกต่อ
 *   APPLY=1 CONFIRM="<ชื่อโครงการ>"   เขียนจริง
 *   MAX_CHANGES=800                  เพดานกันเลือกพลาด (0 = ไม่จำกัด)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { planAssignment, suffixQuestions } from "./lib/assignTypes.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const DATA = env("DATA", resolve(here, "data/loveit-room-types.json"));
const TOLERANCE = Number(env("SIZE_TOLERANCE", "0"));
const ONLY_BUILDING = env("ONLY_BUILDING").toUpperCase().split(/[,\s]+/).filter(Boolean);
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const CONFIRM = env("CONFIRM");
const MAX_CHANGES = Number(env("MAX_CHANGES", "800"));
const SUFFIX_MAP_PATH = env("SUFFIX_MAP", resolve(here, "data/loveit-unit-suffix-types.json"));
const WRITE_TEMPLATE = env("WRITE_TEMPLATE");

const log = (...a) => console.log(new Date().toISOString(), ...a);

const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}

async function call(path, init = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!res.ok) {
    const err = new Error(`${init.method ?? "GET"} ${path} → ${res.status} ${body?.error ?? text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

try {
  const file = JSON.parse(readFileSync(DATA, "utf8"));
  const PROJECT = file.project ?? "Project LOVEIT";
  const types = (file.types ?? []).filter((t) => !ONLY_BUILDING.length || ONLY_BUILDING.includes(String(t.building).toUpperCase()));
  if (!types.length) { console.error(`ไม่มีแบบห้องในไฟล์ ${DATA}`); process.exit(1); }

  let token = BOOKING_TOKEN;
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  else {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }

  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: PROJECT });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  let rooms = [...byId.values()];
  if (ONLY_BUILDING.length) rooms = rooms.filter((r) => ONLY_BUILDING.includes(String(r.Building ?? "").trim().toUpperCase()));
  log(`โครงการ ${PROJECT} — ห้อง ${rooms.length} ห้อง · แบบห้อง ${types.length} แบบ${ONLY_BUILDING.length ? ` (เฉพาะตึก ${ONLY_BUILDING.join(", ")})` : ""}`);
  if (TOLERANCE > 0) log(`ยอมให้ขนาดคลาดได้ ±${TOLERANCE} ตร.ม.`);

  let suffixMap = null;
  if (existsSync(SUFFIX_MAP_PATH)) {
    suffixMap = JSON.parse(readFileSync(SUFFIX_MAP_PATH, "utf8"))?.map ?? null;
    const filled = Object.values(suffixMap ?? {}).reduce((n, m) => n + Object.values(m).filter(Boolean).length, 0);
    log(`ใช้แผนที่เลขท้ายห้องจาก ${SUFFIX_MAP_PATH} — กรอกไว้ ${filled} ตำแหน่ง`);
  }

  const plan = planAssignment(rooms, types, { tolerance: TOLERANCE, suffixMap });

  // สรุปว่าแต่ละแบบจะได้ห้องกี่ห้อง
  const perType = new Map();
  for (const a of plan.assign) perType.set(a.to, (perType.get(a.to) ?? 0) + 1);
  console.log("\nแบบห้องที่จะถูกผูก");
  for (const t of types) {
    const name = `${t.building} · ${t.type}`;
    const n = perType.get(name) ?? 0;
    console.log(` ${name.padEnd(16)} ${t.sqm} ตร.ม. ${t.bedrooms} นอน →`, n ? `${n} ห้อง` : "— ไม่มีห้องไหนตรง");
  }

  if (plan.ambiguous.length) {
    console.log(`\n⚠ ยังชี้ชัดไม่ได้ ${plan.ambiguous.length} ห้อง — ขนาดเดียวกันมีหลายแบบ`);
    console.log("   แยกได้ด้วยตำแหน่งห้องบนชั้น (เลขท้าย) เปิดผังชั้นครั้งเดียวแล้วกรอกตามนี้");
    for (const g of suffixQuestions(plan.ambiguous)) {
      console.log(`\n   ตึก ${g.building}`);
      for (const r of g.rows) {
        console.log(`     เลขท้าย ${r.suffix} · ${String(r.rooms.length).padStart(3)} ห้อง → ${r.candidates.join(" หรือ ")}   (เช่น ${r.rooms.slice(0, 4).join(", ")})`);
      }
    }
  }

  if (WRITE_TEMPLATE) {
    // ไฟล์เปล่าให้เอาไปกรอก — ใส่เฉพาะตำแหน่งที่ยังชี้ชัดไม่ได้ ที่เหลือระบบรู้เองจากขนาด
    const map = {};
    for (const g of suffixQuestions(plan.ambiguous)) {
      map[g.building] = {};
      for (const r of g.rows) map[g.building][r.suffix] = "";
    }
    writeFileSync(WRITE_TEMPLATE, JSON.stringify({
      note: "กรอกชื่อแบบของแต่ละตำแหน่ง เช่น \"TYPE 001\" (ไม่ต้องใส่ชื่อตึกนำหน้า) · เว้นว่าง = ให้ระบบเดาจากขนาดเหมือนเดิม",
      map,
    }, null, 2));
    log(`เขียนไฟล์ให้กรอกแล้ว: ${WRITE_TEMPLATE}`);
  }
  if (plan.unmatched.length) {
    console.log(`\n⚠ จับคู่ไม่ได้เลย ${plan.unmatched.length} ห้อง`);
    const grouped = new Map();
    for (const a of plan.unmatched) {
      if (!grouped.has(a.reason)) grouped.set(a.reason, []);
      grouped.get(a.reason).push(String(a.room.Room));
    }
    for (const [reason, list] of grouped) console.log(`   ${reason} — ${list.length} ห้อง: ${list.slice(0, 20).join(", ")}${list.length > 20 ? " …" : ""}`);
  }

  console.log("");
  log(`จะเปลี่ยน ${plan.assign.length} ห้อง · ตรงอยู่แล้ว ${plan.unchanged.length} ห้อง · ชี้ชัดไม่ได้ ${plan.ambiguous.length} · จับคู่ไม่ได้ ${plan.unmatched.length} · ข้ามล็อบบี้ ${plan.skipped.length}`);
  if (!plan.assign.length) process.exit(0);

  if (MAX_CHANGES > 0 && plan.assign.length > MAX_CHANGES) {
    console.error(`หยุดไว้ก่อน: จะเปลี่ยน ${plan.assign.length} ห้อง (เกิน MAX_CHANGES=${MAX_CHANGES})`);
    process.exit(1);
  }
  if (!APPLY) {
    console.log(`\nนี่คือการดูแผนเท่านั้น ยังไม่ได้แก้อะไร`);
    console.log(`เขียนจริงด้วย:  APPLY=1 CONFIRM="${PROJECT}"`);
    process.exit(0);
  }
  if (CONFIRM.trim().toLowerCase() !== PROJECT.trim().toLowerCase()) {
    console.error(`CONFIRM ไม่ตรงกับชื่อโครงการ — ต้องใส่ CONFIRM="${PROJECT}"`);
    process.exit(1);
  }

  let done = 0;
  const failed = [];
  for (const a of plan.assign) {
    try {
      // ส่งเฉพาะช่อง type — ช่องที่ไม่ได้ส่งมาเซิร์ฟเวอร์คงค่าเดิมไว้
      await call(`/api/admin/rooms/${encodeURIComponent(a.room.id)}`, { method: "PUT", body: JSON.stringify({ Type: a.to }) }, token);
      done++;
      if (done % 50 === 0) log(`… ${done}/${plan.assign.length}`);
    } catch (e) {
      failed.push(`${a.room.Room}: ${e.message}`);
    }
  }
  log(`เสร็จ: เปลี่ยน ${done} ห้อง${failed.length ? ` · ล้มเหลว ${failed.length} ห้อง` : ""}`);
  for (const f of failed.slice(0, 20)) console.error("  ✖", f);
  if (failed.length) process.exit(1);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
