#!/usr/bin/env node
/**
 * ทำไฟล์นำเข้าแก้ขนาดห้องให้ตรงกับแผ่น ROOM LAYOUT PLAN
 *
 *   BOOKING_TOKEN=… ONLY_BUILDING=C OUT=/tmp/fix-c.csv node scripts/fix-room-sizes.mjs
 *   BOOKING_TOKEN=… ONLY_BUILDING=D OUT=/tmp/fix-d.csv node scripts/fix-room-sizes.mjs
 *
 * **สคริปต์นี้ไม่เขียนอะไรลงระบบเลย** — อ่านห้องมาเทียบกับแผ่น แล้วเขียนเป็นไฟล์ CSV
 * เอาไปนำเข้าเองที่หน้า Project Management › Import Units โหมด **Update**
 * (ไฟล์มีแค่คอลัมน์ Project, Room, Size ช่องอื่นของห้องจึงไม่ถูกแตะ)
 *
 * ขนาดห้องตึก C/D ในระบบเพี้ยนจากแผ่น 1–4 ตร.ม. ลูกค้าเห็นเลขผิดในหน้าจอง
 * และการผูกห้องเข้ากับแบบห้องก็จับคู่ผิดตาม แก้ขนาดก่อนแล้วค่อยผูกแบบจะแม่นกว่ามาก
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   DATA, SUFFIX_MAP                 ค่าเริ่มต้นชี้ไป scripts/data/ ของโครงการ
 *   ONLY_BUILDING=C                  ทำทีละตึก (แนะนำ)
 *   SIZE_TOLERANCE=4                 ขนาดที่ต่างกันเกินนี้ถือว่าชี้ชัดไม่ได้ ไม่แก้
 *   OUT=/tmp/fix.csv                 ที่เก็บไฟล์นำเข้า (ไม่ใส่ = แสดงบนจอเฉยๆ)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { planSizeFix, suffixOf, toCsv } from "./lib/fixSizes.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const DATA = env("DATA", resolve(here, "data/loveit-room-types.json"));
const SUFFIX_MAP_PATH = env("SUFFIX_MAP", resolve(here, "data/loveit-unit-suffix-types.json"));
const ONLY_BUILDING = env("ONLY_BUILDING").toUpperCase();
const TOLERANCE = Number(env("SIZE_TOLERANCE", "4"));
const OUT = env("OUT");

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
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} → ${res.status} ${body?.error ?? text.slice(0, 200)}`);
  return body;
}

try {
  const file = JSON.parse(readFileSync(DATA, "utf8"));
  const PROJECT = file.project ?? "Project LOVEIT";
  const types = file.types ?? [];
  const suffixMap = existsSync(SUFFIX_MAP_PATH) ? JSON.parse(readFileSync(SUFFIX_MAP_PATH, "utf8"))?.map ?? null : null;

  let token = BOOKING_TOKEN;
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา");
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
  if (ONLY_BUILDING) rooms = rooms.filter((r) => String(r.Building ?? "").trim().toUpperCase() === ONLY_BUILDING);
  log(`ห้อง ${rooms.length} ห้อง${ONLY_BUILDING ? ` (ตึก ${ONLY_BUILDING})` : ""} · ยอมขนาดต่างได้ถึง ${TOLERANCE} ตร.ม.`);

  const plan = planSizeFix(rooms, types, { tolerance: TOLERANCE, suffixMap, bigJump: Number(env("BIG_JUMP", "5")) });

  // สรุปเป็น ตำแหน่งห้อง (เลขท้าย) จะได้ตรวจง่าย — ตำแหน่งเดียวกันทุกชั้นต้องได้ขนาดเท่ากัน
  const bySuffix = new Map();
  for (const c of plan.change) {
    const k = `${c.room.Building}::${suffixOf(c.room.Room)}`;
    if (!bySuffix.has(k)) bySuffix.set(k, { ...c, rooms: [] });
    bySuffix.get(k).rooms.push(c.room.Room);
  }
  console.log("\nขนาดที่จะแก้ (ดูเป็นตำแหน่งห้อง)");
  console.log("ตึก/เลขท้าย".padEnd(14), "เดิม".padStart(6), "→", "ใหม่".padStart(6), " ห้อง", "  ที่มา");
  for (const [k, c] of [...bySuffix].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(k.padEnd(14), String(c.from).padStart(6), "→", String(c.to).padStart(6), String(c.rooms.length).padStart(5), " ", c.byPlan ? "ผัง" : c.reason);
  }

  const jumps = plan.change.filter((c) => c.bigJump);
  if (jumps.length) {
    const by = new Map();
    for (const c of jumps) {
      const k = `${c.room.Building}::${suffixOf(c.room.Room)} ${c.from} → ${c.to}`;
      if (!by.has(k)) by.set(k, 0);
      by.set(k, by.get(k) + 1);
    }
    console.log(`\n⚠ ขนาดเปลี่ยนกระโดดเกิน ${env("BIG_JUMP", "5")} ตร.ม. ${jumps.length} ห้อง — ตรวจว่ากรอกผังถูกไหม ก่อนนำเข้า`);
    for (const [k, n] of [...by].sort()) console.log(`   ${k} (${n} ห้อง)`);
  }

  if (plan.unsure.length) {
    const grouped = new Map();
    for (const u of plan.unsure) {
      const k = `${u.room.Building}::${suffixOf(u.room.Room)} · ${u.reason}`;
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k).push(u.room.Room);
    }
    console.log(`\n⚠ ชี้ชัดไม่ได้ ${plan.unsure.length} ห้อง — ไม่ใส่ในไฟล์นำเข้า`);
    for (const [k, list] of [...grouped].sort()) console.log(`   ${k} — ${list.length} ห้อง: ${list.slice(0, 10).join(", ")}${list.length > 10 ? " …" : ""}`);
  }

  console.log("");
  log(`จะแก้ ${plan.change.length} ห้อง · ถูกอยู่แล้ว ${plan.same.length} ห้อง · ชี้ชัดไม่ได้ ${plan.unsure.length} ห้อง`);
  if (!plan.change.length) process.exit(0);

  const csv = toCsv(plan.change, PROJECT);
  if (OUT) {
    writeFileSync(OUT, csv);
    log(`เขียนไฟล์นำเข้าแล้ว: ${OUT}`);
    console.log(`\nเอาไปนำเข้าที่ Project Management › Import Units โหมด **Update**`);
    console.log(`ไฟล์มีแค่คอลัมน์ Project, Room, Size — ช่องอื่นของห้องไม่ถูกแตะ`);
  } else {
    console.log("\n" + csv.split("\n").slice(0, 11).join("\n"));
    console.log(`… (ทั้งหมด ${plan.change.length} แถว) ใส่ OUT=/tmp/fix.csv เพื่อเขียนเป็นไฟล์`);
  }
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
