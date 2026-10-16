#!/usr/bin/env node
/**
 * ทำไฟล์นำเข้าแก้ขนาดห้องให้ตรงกับแผ่น ROOM LAYOUT PLAN
 *
 *   BOOKING_TOKEN=… ONLY_BUILDING=C OUT=/tmp/fix-c.csv node scripts/fix-room-sizes.mjs
 *   BOOKING_TOKEN=… ONLY_BUILDING=D OUT=/tmp/fix-d.csv node scripts/fix-room-sizes.mjs
 *
 * ค่าเริ่มต้น **ไม่เขียนอะไรลงระบบเลย** — อ่านห้องมาเทียบกับแผ่น แล้วเขียนเป็นไฟล์ CSV
 * เอาไปนำเข้าเองที่หน้า Project Management › Import Units โหมด **Update**
 * (ไฟล์มีแค่คอลัมน์ Project, Room, Size ช่องอื่นของห้องจึงไม่ถูกแตะ)
 *
 * ใส่ APPLY=1 เพื่อให้สคริปต์เขียนเองผ่าน PUT /api/admin/rooms/:id — ส่งเฉพาะช่อง Size
 * ช่องอื่นของห้องเซิร์ฟเวอร์คงค่าเดิมไว้ ใช้เมื่อนำเข้าผ่านหน้าเว็บแล้วไม่ติด
 *
 * ขนาดห้องตึก C/D ในระบบเพี้ยนจากแผ่น 1–4 ตร.ม. ลูกค้าเห็นเลขผิดในหน้าจอง
 * และการผูกห้องเข้ากับแบบห้องก็จับคู่ผิดตาม แก้ขนาดก่อนแล้วค่อยผูกแบบจะแม่นกว่ามาก
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   DATA, SUFFIX_MAP                 ค่าเริ่มต้นชี้ไป scripts/data/ ของโครงการ
 *   ONLY_BUILDING=C หรือ "C,D"        ทำเฉพาะตึกที่ระบุ (แนะนำ เวลายังไม่มั่นใจบางตึก)
 *   SIZE_TOLERANCE=4                 ขนาดที่ต่างกันเกินนี้ถือว่าชี้ชัดไม่ได้ ไม่แก้
 *   OUT=/tmp/fix.csv                 ที่เก็บไฟล์นำเข้า (ไม่ใส่ = แสดงบนจอเฉยๆ)
 *   APPLY=1 CONFIRM="ชื่อโครงการ"     เขียนขนาดลงระบบเลย แทนการทำไฟล์
 *   MAX_CHANGES=300                  เกินนี้หยุดไว้ก่อน
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { floorOf, planSizeFix, suffixOf, toCsv } from "./lib/fixSizes.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const DATA = env("DATA", resolve(here, "data/loveit-room-types.json"));
const SUFFIX_MAP_PATH = env("SUFFIX_MAP", resolve(here, "data/loveit-unit-suffix-types.json"));
const ONLY_BUILDING = env("ONLY_BUILDING").toUpperCase().split(/[,\s]+/).filter(Boolean);
const TOLERANCE = Number(env("SIZE_TOLERANCE", "4"));
const OUT = env("OUT");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const CONFIRM = env("CONFIRM");
const MAX_CHANGES = Number(env("MAX_CHANGES", "300"));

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
  if (ONLY_BUILDING.length) rooms = rooms.filter((r) => ONLY_BUILDING.includes(String(r.Building ?? "").trim().toUpperCase()));
  log(`ห้อง ${rooms.length} ห้อง${ONLY_BUILDING.length ? ` (ตึก ${ONLY_BUILDING.join(", ")})` : ""} · ยอมขนาดต่างได้ถึง ${TOLERANCE} ตร.ม.`);

  const plan = planSizeFix(rooms, types, { tolerance: TOLERANCE, suffixMap, bigJump: Number(env("BIG_JUMP", "5")) });

  // สรุปเป็น ตำแหน่งห้อง (เลขท้าย) จะได้ตรวจง่าย — ตำแหน่งเดียวกันทุกชั้นต้องได้ขนาดเท่ากัน
  // นับห้องที่ "ถูกอยู่แล้ว" ของตำแหน่งนั้นไว้ด้วย เพราะถ้าผังตรงกับ 7 ห้องแต่ค้านห้องเดียว
  // ห้องเดียวนั้นคือจุดที่ต้องไปดู ไม่ใช่ผัง
  const key = (r) => `${r.Building}::${suffixOf(r.Room)}`;
  const agree = new Map();
  for (const r of plan.same) agree.set(key(r), (agree.get(key(r)) ?? 0) + 1);

  const bySuffix = new Map();
  for (const c of plan.change) {
    const k = key(c.room);
    if (!bySuffix.has(k)) bySuffix.set(k, { ...c, rooms: [] });
    bySuffix.get(k).rooms.push(c.room.Room);
  }
  for (const g of bySuffix.values()) g.rooms.sort((a, b) => String(a).localeCompare(String(b)));

  console.log("\nขนาดที่จะแก้ (ดูเป็นตำแหน่งห้อง)");
  console.log("ตึก/เลขท้าย".padEnd(14), "เดิม".padStart(6), "→", "ใหม่".padStart(6), " ห้อง", " ถูกแล้ว", "  ที่มา");
  for (const [k, c] of [...bySuffix].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ok = agree.get(k) ?? 0;
    console.log(k.padEnd(14), String(c.from).padStart(6), "→", String(c.to).padStart(6), String(c.rooms.length).padStart(5), String(ok).padStart(8), " ", c.byPlan ? "ผัง" : c.reason);
  }

  // ตำแหน่งที่ผังตรงกับห้องส่วนใหญ่อยู่แล้ว เหลือไม่กี่ห้องที่ค้าน = น่าจะห้องนั้นผิด ไม่ใช่ผังผิด
  // แต่ถ้าห้องที่ค้านอยู่ชั้น 1–2 อาจเป็นห้องคนละแบบจริงๆ เพราะผังชั้น 1–2 ไม่เหมือนชั้น 3–8
  const odd = [...bySuffix].filter(([k, c]) => (agree.get(k) ?? 0) > c.rooms.length);
  if (odd.length) {
    console.log(`\n⚠ ตำแหน่งที่ห้องส่วนใหญ่ถูกอยู่แล้ว แต่มีบางห้องค้าน ${odd.length} ตำแหน่ง — ดูห้องรายตัวก่อน`);
    for (const [k, c] of odd.sort((a, b) => a[0].localeCompare(b[0]))) {
      const low = c.rooms.filter((r) => (floorOf(r) ?? 99) < 3);
      const note = low.length ? ` · ${low.join(", ")} อยู่ชั้น 1–2 ซึ่งผังไม่เหมือนชั้น 3–8 อาจเป็นห้องคนละแบบจริง` : "";
      console.log(`   ${k} ${c.from} → ${c.to} · ค้าน ${c.rooms.length} ห้อง (${c.rooms.join(", ")}) · ถูกแล้ว ${agree.get(k)} ห้อง${note}`);
    }
  }

  const jumps = plan.change.filter((c) => c.bigJump);
  if (jumps.length) {
    const by = new Map();
    for (const c of jumps) {
      const k = `${c.room.Building}::${suffixOf(c.room.Room)} ${c.from} → ${c.to}`;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(c.room.Room);
    }
    console.log(`\n⚠ ขนาดเปลี่ยนกระโดดเกิน ${env("BIG_JUMP", "5")} ตร.ม. ${jumps.length} ห้อง — ตรวจว่ากรอกผังถูกไหม ก่อนนำเข้า`);
    for (const [k, list] of [...by].sort()) {
      const codes = list.sort((a, b) => String(a).localeCompare(String(b)));
      console.log(`   ${k} (${codes.length} ห้อง: ${codes.slice(0, 12).join(", ")}${codes.length > 12 ? " …" : ""})`);
    }
  }

  const offPlan = plan.change.filter((c) => c.offPlan);
  if (offPlan.length) {
    const codes = offPlan.map((c) => c.room.Room).sort((a, b) => String(a).localeCompare(String(b)));
    console.log(`\n⚠ ห้องชั้น 1–2 ที่แก้ตามผัง ${offPlan.length} ห้อง — แผนที่ตำแหน่งอ่านมาจากผังชั้น 3 ชั้น 1–2 ผังไม่เหมือนกัน`);
    console.log(`   ${codes.slice(0, 20).join(", ")}${codes.length > 20 ? ` … (ทั้งหมด ${codes.length} ห้อง)` : ""}`);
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

  if (APPLY) {
    if (CONFIRM.trim().toLowerCase() !== PROJECT.trim().toLowerCase()) {
      console.error(`ต้องใส่ CONFIRM="${PROJECT}" ให้ตรงชื่อโครงการ จึงจะเขียนจริง`);
      process.exit(2);
    }
    if (MAX_CHANGES > 0 && plan.change.length > MAX_CHANGES) {
      console.error(`หยุดไว้ก่อน: จะแก้ ${plan.change.length} ห้อง (เกิน MAX_CHANGES=${MAX_CHANGES})`);
      process.exit(2);
    }
    let done = 0;
    const failed = [];
    for (const c of plan.change) {
      try {
        // ส่งเฉพาะช่อง Size — เซิร์ฟเวอร์อัปเดต sizeValue ให้เอง ช่องอื่นคงค่าเดิม
        await call(`/api/admin/rooms/${encodeURIComponent(c.room.id)}`, { method: "PUT", body: JSON.stringify({ Size: c.to }) }, token);
        done++;
        if (done % 50 === 0) log(`… ${done}/${plan.change.length}`);
      } catch (e) {
        failed.push(`${c.room.Room}: ${e.message}`);
      }
    }
    log(`เสร็จ: แก้ขนาด ${done} ห้อง${failed.length ? ` · ล้มเหลว ${failed.length} ห้อง` : ""}`);
    for (const f of failed.slice(0, 20)) console.error("  ✖", f);
    process.exit(failed.length ? 1 : 0);
  }

  const csv = toCsv(plan.change, PROJECT);
  if (OUT) {
    writeFileSync(OUT, csv);
    log(`เขียนไฟล์นำเข้าแล้ว: ${OUT}`);
    console.log(`\nเอาไปนำเข้าที่ Project Management › Import Units โหมด **Update**`);
    console.log(`ไฟล์มีแค่คอลัมน์ Project, Room, Size — ช่องอื่นของห้องไม่ถูกแตะ`);
  } else {
    console.log("\n" + csv.split("\n").slice(0, 11).join("\n"));
    console.log(`… (ทั้งหมด ${plan.change.length} แถว) ใส่ OUT=/tmp/fix.csv เพื่อเขียนเป็นไฟล์`);
    console.log(`หรือให้สคริปต์เขียนเองเลย: APPLY=1 CONFIRM="${PROJECT}"`);
  }
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
