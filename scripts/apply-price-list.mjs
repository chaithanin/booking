#!/usr/bin/env node
/**
 * ปรับราคา TQ / FQ และขนาดห้อง LOVEIT ตามใบราคา .xlsx (Price List)
 *
 *   # ดูผลต่างก่อน ไม่เขียนอะไร
 *   BOOKING_TOKEN=… FILE=Price_List.xlsx node scripts/apply-price-list.mjs
 *
 *   # เขียนจริง ต้องใส่ทั้ง APPLY=1 และพิมพ์ชื่อโครงการใน CONFIRM ให้ตรง
 *   BOOKING_TOKEN=… FILE=Price_List.xlsx APPLY=1 CONFIRM="Project LOVEIT" node scripts/apply-price-list.mjs
 *
 * แก้เฉพาะ PriceTQ · PriceFQ · Size — ไม่แตะ TC, ราคาหลัก, Type, Location, สถานะ, ลูกค้า
 * (ส่งค่าเดิมของ Price/PriceTC กลับไปด้วย เพราะเซิร์ฟเวอร์คำนวณสองช่องนี้ใหม่เมื่อได้ราคาโควตา)
 * กติกาเต็มอยู่ที่หัวไฟล์ scripts/lib/priceList.mjs
 *
 * ชั้นกันพลาด
 *   1. ไม่ใส่ APPLY=1 = ดูอย่างเดียว
 *   2. ต้องพิมพ์ชื่อโครงการใน CONFIRM ให้ตรง
 *   3. ราคาเขียนเฉพาะห้อง Available (PRICE_SCOPE=all เพื่อรวมห้องที่ขาย/จองแล้ว)
 *   4. รายการที่เปลี่ยนมากผิดปกติ (ราคา > ±25% · ขนาด > ±20%) ถูกกันไว้ ต้อง ALLOW_LARGE=1
 *   5. เกิน MAX_CHANGES (ค่าเริ่มต้น 400 ห้อง) หยุดไว้ก่อน
 *
 * env:
 *   FILE=<ใบราคา.xlsx> (บังคับ)
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD) บัญชีที่มีสิทธิ์ room.view และแก้ห้อง (แอดมิน)
 *   PROJECT="Project LOVEIT" · PRICE_SCOPE=available|all · SIZE_SCOPE=all|available
 *   OUT=report.json  เขียนรายงานเต็ม
 */
import { writeFileSync } from "node:fs";
import { readXlsxRows } from "./lib/xlsx.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";
import { parsePriceList, planPriceList, putBody } from "./lib/priceList.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const FILE = env("FILE");
const PROJECT = env("PROJECT", "Project LOVEIT");
const PRICE_SCOPE = env("PRICE_SCOPE", "available");
const SIZE_SCOPE = env("SIZE_SCOPE", "all");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const CONFIRM = env("CONFIRM");
const ALLOW_LARGE = ["1", "true", "yes"].includes(env("ALLOW_LARGE").toLowerCase());
const MAX_CHANGES = Number(env("MAX_CHANGES", "400"));
const OUT = env("OUT");

const log = (...a) => console.log(new Date().toISOString(), ...a);
const baht = (n) => Number(n || 0).toLocaleString("en-US");

if (!FILE) { console.error("ต้องระบุ FILE=<ใบราคา.xlsx>"); process.exit(2); }
if (!["available", "all"].includes(PRICE_SCOPE)) { console.error("PRICE_SCOPE ต้องเป็น available หรือ all"); process.exit(2); }
if (!["all", "available"].includes(SIZE_SCOPE)) { console.error("SIZE_SCOPE ต้องเป็น all หรือ available"); process.exit(2); }
const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) { console.error(credProblem); process.exit(2); }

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
  const { records, skipped } = parsePriceList(readXlsxRows(FILE));
  log(`ใบราคา ${FILE}: ห้องที่ใช้ได้ ${records.length} · มีราคา ${records.filter((r) => r.tq > 0 && r.fq > 0).length} · แถวที่ข้าม ${skipped.length}`);
  for (const s of skipped) console.log(`  ⚠ แถว ${s.line}: ${s.building || "?"} ${s.unit || "?"} — ${s.reason}${s.tq ? ` (TQ ${baht(s.tq)} / FQ ${baht(s.fq)})` : ""}`);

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
  const rooms = [...byId.values()];
  log(`โครงการ ${PROJECT} — โหลดห้องมา ${rooms.length} ห้อง`);
  if (!rooms.length) { console.error("ไม่พบห้องของโครงการนี้ — ตรวจชื่อโครงการอีกครั้ง"); process.exit(1); }

  const plan = planPriceList(records, rooms, { priceScope: PRICE_SCOPE, sizeScope: SIZE_SCOPE });
  const large = plan.updates.filter((u) => u.large.length);
  const writable = plan.updates.filter((u) => ALLOW_LARGE || !u.large.length);

  console.log(`\nห้อง · สถานะ · ผลต่าง`);
  for (const u of plan.updates) {
    const bits = Object.entries(u.changes).map(([k, c]) => `${k} ${baht(c.from)} → ${baht(c.to)}`);
    console.log(`  ${String(u.room.Room).padEnd(8)} ${String(u.room.Status).padEnd(16)} ${bits.join(" · ")}${u.large.length ? `   ⛔ เปลี่ยนมากผิดปกติ (${u.large.join(", ")})` : ""}`);
  }
  console.log("");
  log(`จะแก้ ${writable.length} ห้อง · ไม่เปลี่ยน ${plan.unchanged.length} ห้อง · ห้องที่ขาย/จองแล้ว คงราคาเดิม ${plan.skippedStatus.length} ห้อง`);
  if (large.length) log(`⛔ ${large.length} ห้องเปลี่ยนมากผิดปกติ${ALLOW_LARGE ? " (ALLOW_LARGE=1 จึงรวมไว้)" : " — ถูกกันไว้ ตรวจรายการแล้วใส่ ALLOW_LARGE=1 ถ้ายืนยัน"}`);
  if (plan.missingInBooking.length) log(`⚠ ใบราคามีแต่ Booking ไม่มีห้อง ${plan.missingInBooking.length}: ${plan.missingInBooking.slice(0, 15).map((r) => `${r.building}${r.unit}`).join(", ")}${plan.missingInBooking.length > 15 ? " …" : ""}`);
  if (plan.ambiguous.length) log(`⚠ จับคู่ไม่ได้เพราะซ้ำ ${plan.ambiguous.length}: ${plan.ambiguous.map((r) => `${r.building}${r.unit}`).join(", ")}`);
  if (plan.badPrice.length) log(`⚠ ราคาผิดปกติ (FQ ต่ำกว่า TQ) ${plan.badPrice.length}: ${plan.badPrice.map((r) => r.room).join(", ")}`);
  log(`ℹ ห้องไม่มีราคาในใบราคา ${plan.noPrice.length} ห้อง (ไม่แตะราคา) · ห้องใน Booking ที่ไม่อยู่ในใบราคา ${plan.notInSheet.length} ห้อง`);

  if (OUT) {
    writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), file: FILE, project: PROJECT, priceScope: PRICE_SCOPE, sizeScope: SIZE_SCOPE, applied: false, skippedRows: skipped,
      updates: plan.updates.map((u) => ({ room: u.room.Room, status: u.room.Status, changes: u.changes, large: u.large })), skippedStatus: plan.skippedStatus, unchanged: plan.unchanged,
      missingInBooking: plan.missingInBooking, ambiguous: plan.ambiguous, badPrice: plan.badPrice, noPrice: plan.noPrice, notInSheet: plan.notInSheet }, null, 2));
    log(`เขียนรายงานที่ ${OUT}`);
  }

  if (!writable.length) { log("ไม่มีอะไรต้องเขียน"); process.exit(0); }
  if (MAX_CHANGES > 0 && writable.length > MAX_CHANGES) {
    console.error(`\nหยุดไว้ก่อน: จะแก้ ${writable.length} ห้อง (เกิน MAX_CHANGES=${MAX_CHANGES}) — ตรวจรายการแล้วรันซ้ำด้วย MAX_CHANGES ที่สูงขึ้น`);
    process.exit(1);
  }
  if (!APPLY) {
    console.log(`\nนี่คือการดูผลต่างเท่านั้น ยังไม่ได้เขียนอะไร`);
    console.log(`เขียนจริงด้วย:  APPLY=1 CONFIRM="${PROJECT}" (ใส่เพิ่มจากคำสั่งเดิม)`);
    process.exit(0);
  }
  if (CONFIRM.toLowerCase() !== PROJECT.toLowerCase()) {
    console.error(`\nCONFIRM ไม่ตรงกับชื่อโครงการ — ต้องใส่ CONFIRM="${PROJECT}"`);
    process.exit(1);
  }

  let done = 0;
  const failed = [];
  for (const u of writable) {
    try {
      await call(`/api/admin/rooms/${encodeURIComponent(u.room.id)}`, { method: "PUT", body: JSON.stringify(putBody(u)) }, token);
      done++;
      if (done % 50 === 0) log(`… ${done}/${writable.length}`);
    } catch (e) {
      failed.push(`${u.room.Room}: ${e.message}`);
    }
  }
  log(`เสร็จ: แก้ ${done} ห้อง${failed.length ? ` · ล้มเหลว ${failed.length} ห้อง` : ""}`);
  for (const f of failed.slice(0, 20)) console.error("  ✖", f);
  if (failed.length) process.exit(1);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
