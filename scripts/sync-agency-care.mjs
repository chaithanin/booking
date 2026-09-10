#!/usr/bin/env node
/**
 * ซิงก์ยอดขายเอเจนซี่จาก Booking → Agency Care ผ่าน API ที่มีอยู่แล้วทั้งสองฝั่ง (ไม่แก้โค้ด/ฐานข้อมูล Agency Care)
 *
 *   Booking     GET  /api/integration/v1/agencies/sales      (API key จากหน้า Menu → Integrations)
 *   Agency Care POST /api/auth/login, GET /api/agencies, PATCH /api/agencies/:id   (ผู้ใช้ role admin/closer)
 *
 * รันเองหรือเป็น Cloud Run Job ตามตาราง (ดู docs/integration-api.md ข้อ 6):
 *   BOOKING_API_KEY=bk_live_… AGENCY_CARE_URL=https://… AGENCY_CARE_EMAIL=… AGENCY_CARE_PASSWORD=… node scripts/sync-agency-care.mjs
 * ตัวเลือก: BOOKING_API_URL (ค่าเริ่มต้น https://booking.chaithanin.com), DRY_RUN=1 (แสดงผลอย่างเดียว ไม่เขียน), PROJECT=<ชื่อโครงการ> (เฉพาะโครงการ)
 *
 * จับคู่เอเจนซี่: ค่า agency ใน Booking เทียบกับ code → name → ชื่อแบบตัดเครื่องหมาย/คำลงท้ายบริษัท ("Promistar Co.,LTD" = "Promistar Co., Ltd.")
 * อัปเดต: totalUnitsSold, lastUnitsSold (ขายใน 30 วัน), lastSaleDate, sellsOurProjects, mainProjects — เฉพาะเมื่อค่าเปลี่ยน
 */
import { buildAgencyMatcher } from "./lib/agencyMatch.mjs";
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const KEY = env("BOOKING_API_KEY");
const AC = env("AGENCY_CARE_URL").replace(/\/$/, "");
const EMAIL = env("AGENCY_CARE_EMAIL");
const PASSWORD = env("AGENCY_CARE_PASSWORD");
const DRY = ["1", "true", "yes"].includes(env("DRY_RUN").toLowerCase());
const PROJECT = env("PROJECT");
const missing = [["BOOKING_API_KEY", KEY], ["AGENCY_CARE_URL", AC], ["AGENCY_CARE_EMAIL", EMAIL], ["AGENCY_CARE_PASSWORD", PASSWORD]].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error(`Missing env: ${missing.join(", ")}`); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);
async function call(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) } });
  const text = await res.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${url.replace(/\?.*$/, "")} → ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}
const norm = (s) => String(s || "").trim().toLowerCase();

// 1. ยอดขายจาก Booking
const sales = await call(`${BOOKING}/api/integration/v1/agencies/sales${PROJECT ? `?project=${encodeURIComponent(PROJECT)}` : ""}`, { headers: { Authorization: `Bearer ${KEY}` } });
log(`Booking: ${sales.count} agencies with sales (generated ${sales.generatedAt})`);

// 2. ล็อกอิน Agency Care + รายชื่อเอเจนซี่
const login = await call(`${AC}/api/auth/login`, { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
const token = login.accessToken || login.access_token || login.token;
if (!token) throw new Error("Agency Care login did not return accessToken");
const H = { Authorization: `Bearer ${token}` };
const listRaw = await call(`${AC}/api/agencies`, { headers: H });
const agencies = Array.isArray(listRaw) ? listRaw : Array.isArray(listRaw?.data) ? listRaw.data : Array.isArray(listRaw?.items) ? listRaw.items : [];
log(`Agency Care: ${agencies.length} agencies`);
const match = buildAgencyMatcher(agencies);

// 3. เทียบ (รวมรายการ Booking ที่ชี้เอเจนซี่เดียวกัน เช่น กรอกทั้ง "AG-002" และ "Siam Estate") แล้วอัปเดต
const since30 = Date.now() - 30 * 86400000;
const result = { matched: 0, updated: 0, unchanged: 0, unmatched: [], failed: [] };
const merged = new Map(); // agency id → { target, sold, lastSaleAt, projects, units }
for (const s of sales.data) {
  const hit = match(s.agency);
  if (!hit) { result.unmatched.push(`${s.agency} (sold ${s.sold})`); continue; }
  const target = hit.agency;
  if (hit.how === "normalized") log(`matched "${s.agency}" → ${target.code} ${target.name} (by normalized name)`);
  const m = merged.get(target.id) ?? { target, sold: 0, lastSaleAt: null, projects: [], units: [] };
  m.sold += s.sold;
  if (s.lastSaleAt && (!m.lastSaleAt || s.lastSaleAt > m.lastSaleAt)) m.lastSaleAt = s.lastSaleAt;
  m.projects.push(...Object.keys(s.projects || {}));
  m.units.push(...s.units);
  merged.set(target.id, m);
}
/** รวมชื่อโครงการโดยไม่สนตัวพิมพ์ใหญ่/เล็ก — คงการสะกดที่ Agency Care มีอยู่แล้ว */
const mergeProjects = (existing, incoming) => { const out = [...existing]; const seen = new Set(existing.map(norm)); for (const p of incoming) { if (p && !seen.has(norm(p))) { seen.add(norm(p)); out.push(p); } } return out; };
for (const s of merged.values()) {
  const target = s.target;
  result.matched++;
  const last30 = s.units.filter((u) => u.statusCode === "SOLD" && u.bookingTime && new Date(u.bookingTime).getTime() >= since30).length;
  const projects = mergeProjects(Array.isArray(target.mainProjects) ? target.mainProjects : [], s.projects);
  const patch = {};
  if ((target.totalUnitsSold ?? 0) !== s.sold) patch.totalUnitsSold = s.sold;
  if ((target.lastUnitsSold ?? 0) !== last30) patch.lastUnitsSold = last30;
  if (s.sold > 0 && target.sellsOurProjects !== true) patch.sellsOurProjects = true;
  if (s.lastSaleAt && (!target.lastSaleDate || new Date(target.lastSaleDate).toISOString().slice(0, 10) !== s.lastSaleAt.slice(0, 10))) patch.lastSaleDate = s.lastSaleAt;
  if (projects.length !== (target.mainProjects?.length ?? 0)) patch.mainProjects = projects;
  if (!Object.keys(patch).length) { result.unchanged++; continue; }
  log(`${DRY ? "[dry-run] " : ""}${target.code} ${target.name}: ${JSON.stringify(patch)}`);
  if (DRY) { result.updated++; continue; }
  try { await call(`${AC}/api/agencies/${target.id}`, { method: "PATCH", headers: H, body: JSON.stringify(patch) }); result.updated++; }
  catch (e) { result.failed.push(`${target.code}: ${e.message}`); }
}
log(`Done: matched ${result.matched}, updated ${result.updated}, unchanged ${result.unchanged}, unmatched ${result.unmatched.length}, failed ${result.failed.length}${DRY ? " (dry-run, nothing written)" : ""}`);
if (result.unmatched.length) log("Unmatched (set the Agency field in Booking to the Agency Care code or exact name):", result.unmatched.join(" | "));
if (result.failed.length) { log("Failed:", result.failed.join(" | ")); process.exit(1); }
