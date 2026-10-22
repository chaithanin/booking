#!/usr/bin/env node
/**
 * ล้างแถวสิทธิ์เอเจนซี่ที่ไม่มีผลออกจากฐานข้อมูล
 *
 *   BOOKING_TOKEN=… node scripts/clean-agency-permissions.mjs                                  # ดูแผน ไม่เขียน
 *   BOOKING_TOKEN=… APPLY=1 CONFIRM="ลบสิทธิ์ที่ไม่มีผล" node scripts/clean-agency-permissions.mjs
 *
 * **ไม่เขียนอะไรจนกว่าจะใส่ APPLY=1** — รันเปล่าคือดูแผนเท่านั้น
 *
 * ที่มา: โค้ดฝั่งหน้าเว็บรุ่นเก่าสร้าง "สิทธิ์ตั้งต้น" ขึ้นมาเองแล้วส่งขึ้น API
 * ฐานข้อมูลจึงมีแถวที่ไม่มีใครเคยตั้ง เซ็นชื่อว่า "System Admin"
 * แถวของบัญชีที่ไม่ได้ติ๊ก isAgency ไม่มีผลอะไรวันนี้ แต่จะมีผลทันทีที่ติ๊กให้ใครสักคน
 *
 * เก็บแถวของบัญชีที่ติ๊ก isAgency ไว้ทั้งหมดโดยไม่แก้ค่า — การตัดสินว่าเอเจนซี่ควรเห็นโครงการไหน
 * เป็นเรื่องของคน ไม่ใช่ของสคริปต์ ปรับได้ที่เมนู "สิทธิ์เอเจนซี่" ในหน้าเว็บ
 *
 * env:
 *   BOOKING_API_URL                  ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_TOKEN                    หรือ BOOKING_USER / BOOKING_PASSWORD
 *   DROP_ADMIN_AGENCIES=1            ลบแถวของบัญชีที่เป็นทั้งแอดมินและเอเจนซี่ด้วย
 *   APPLY=1 CONFIRM="ลบสิทธิ์ที่ไม่มีผล"   เขียนจริง
 *   MAX_DROP=50                      กันพลาด แผนลบเกินนี้จะหยุดไว้ก่อน
 */
import { groupByAgency, looksGenerated, planAgencyPermissionCleanup } from "./lib/agencyPermissionCleanup.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const DROP_ADMIN_AGENCIES = env("DROP_ADMIN_AGENCIES") === "1";
const APPLY = env("APPLY") === "1";
const CONFIRM = env("CONFIRM");
const MAX_DROP = Number(env("MAX_DROP", "50"));
const CONFIRM_PHRASE = "ลบสิทธิ์ที่ไม่มีผล";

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
  let token = BOOKING_TOKEN;
  if (!token) {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }

  const users = (await call("/api/users", {}, token))?.data ?? [];
  const permissions = (await call("/api/admin/agency-permissions", {}, token))?.data ?? [];
  log(`ผู้ใช้ ${users.length} คน · แถวสิทธิ์เอเจนซี่ ${permissions.length} แถว`);

  const plan = planAgencyPermissionCleanup(users, permissions, { dropAdminAgencies: DROP_ADMIN_AGENCIES });
  const generated = permissions.filter(looksGenerated).length;
  if (generated) console.log(`\nแถวที่เซ็นว่า "System Admin" (โค้ดรุ่นเก่าสร้างเอง ไม่ใช่คนตั้ง): ${generated} แถว`);

  console.log("\nเก็บไว้");
  if (!plan.keep.length) console.log("   (ไม่มี)");
  for (const g of groupByAgency(plan.keep)) console.log(`   ${g.agency.padEnd(16)} ${g.projects.join(", ")}`);

  console.log("\nจะลบ");
  if (!plan.drop.length) console.log("   (ไม่มี)");
  const reasons = new Map();
  for (const d of plan.drop) {
    if (!reasons.has(d.reason)) reasons.set(d.reason, []);
    reasons.get(d.reason).push(d.row);
  }
  for (const [reason, list] of reasons) {
    console.log(`   ${reason} — ${list.length} แถว`);
    for (const g of groupByAgency(list)) console.log(`      ${g.agency.padEnd(16)} ${g.projects.join(", ")}`);
  }

  if (plan.adminAgencies.length && !DROP_ADMIN_AGENCIES) {
    console.log(`\nหมายเหตุ: ${plan.adminAgencies.join(", ")} เป็นทั้งแอดมินและเอเจนซี่`);
    console.log("   แอดมินเห็นทุกอย่างอยู่แล้ว สิทธิ์เอเจนซี่จึงไม่มีผลตราบใดที่ยังเป็นแอดมิน");
    console.log("   เก็บไว้เป็นค่าเริ่มต้นเพราะบัญชีถูกติ๊กว่าเป็นเอเจนซี่จริง · จะลบด้วยก็สั่ง DROP_ADMIN_AGENCIES=1");
  }

  console.log("");
  log(`จะลบ ${plan.drop.length} แถว · เหลือ ${plan.keep.length} แถว`);
  if (!plan.drop.length) process.exit(0);

  if (!APPLY) {
    console.log(`\nยังไม่เขียนอะไร — เขียนจริงด้วย APPLY=1 CONFIRM="${CONFIRM_PHRASE}"`);
    process.exit(0);
  }
  if (CONFIRM !== CONFIRM_PHRASE) {
    console.error(`\nต้องใส่ CONFIRM="${CONFIRM_PHRASE}" ให้ตรง จึงจะเขียนจริง`);
    process.exit(2);
  }
  if (plan.drop.length > MAX_DROP) {
    console.error(`\nแผนใหญ่เกิน MAX_DROP (${plan.drop.length} > ${MAX_DROP}) หยุดไว้ก่อน`);
    process.exit(2);
  }

  // ปลายทางนี้แทนที่ทั้งตาราง (ลบทิ้งแล้วสร้างใหม่) จึงต้องส่งรายการที่ "เก็บไว้" ไปทั้งชุด
  await call("/api/admin/agency-permissions", { method: "POST", body: JSON.stringify({ permissions: plan.keep }) }, token);

  // อ่านกลับมาดูของจริง ไม่เชื่อว่าเขียนสำเร็จเพราะ API ตอบ 200
  const after = (await call("/api/admin/agency-permissions", {}, token))?.data ?? [];
  log(`เสร็จ: ตอนนี้เหลือ ${after.length} แถว`);
  for (const g of groupByAgency(after)) console.log(`   ${g.agency.padEnd(16)} ${g.projects.join(", ")}`);
  if (after.length !== plan.keep.length) {
    console.error(`\n⚠ จำนวนไม่ตรงกับแผน (ตั้งใจเก็บ ${plan.keep.length}) ตรวจที่หน้าเว็บอีกรอบ`);
    process.exit(1);
  }
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
