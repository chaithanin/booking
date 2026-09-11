#!/usr/bin/env node
/**
 * ดูธุรกรรมล่าสุดต่อยูนิตจาก Mango (Api/Public/LastTransaction) — อ่านอย่างเดียว (GET เท่านั้น)
 * เป็นแหล่งเดียวที่มีสถานะ "Holding" ซึ่งชุด All_Transaction_Data ไม่มี
 *
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 node scripts/mango-last-transaction.mjs
 *
 * env:
 *   PROJECT        รหัสโครงการ (pre_event2) เช่น 2026001 — จำเป็น
 *   MANGO_MAINCODE ค่าเริ่มต้น MG1
 *   MANGO_BASE_URL ค่าเริ่มต้น https://chaithanin.mangoanywhere.com/production.re
 *   OUT            ไฟล์ JSON ที่จะเขียน (ค่าเริ่มต้น mango-last-transaction.json) — ปิดบังชื่อลูกค้า/เบอร์โทรแล้ว
 *   SAMPLES        จำนวนแถวตัวอย่างในไฟล์ (ค่าเริ่มต้น 5)
 *
 * พิมพ์: ชื่อคอลัมน์ทั้งหมด, คอลัมน์ที่เดาว่าเป็นรหัสยูนิต/สถานะ, จำนวนแต่ละสถานะ และจำนวนยูนิตที่เป็น Holding
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { indexLastTransaction, lastTransactionRows, maskRow } from "./lib/mangoProbe.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const PROJECT = env("PROJECT") || env("MANGO_PROJECTS");
const OUT = env("OUT", "mango-last-transaction.json");
const SAMPLES = Math.max(0, Number(env("SAMPLES", "5")) || 0);

if (!USER || !PASS) { console.error("ต้องมี MANGO_USER / MANGO_PASS (ใส่ผ่าน environment variable ห้ามฝังในโค้ด)"); process.exit(2); }
if (!PROJECT) { console.error("ต้องมี PROJECT=<pre_event2> เช่น PROJECT=2026001"); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);

try {
  const client = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: USER, password: PASS, maincode: env("MANGO_MAINCODE", "MG1") });
  const info = await client.login();
  log(`login สำเร็จ (${info.method}, maincode=${info.maincode})`);

  const payload = await client.fetchLastTransaction(PROJECT);
  const rows = lastTransactionRows(payload);
  const idx = indexLastTransaction(payload);
  log(`ได้ ${rows.length} แถว จากโครงการ ${PROJECT}`);

  const columns = [...new Set(rows.slice(0, 200).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
  console.log("\ncolumns:", columns.join(", ") || "(ไม่มี)");
  console.log(`คอลัมน์รหัสยูนิต: ${idx.unitKey ?? "เดาไม่ได้"}   คอลัมน์สถานะ: ${idx.statusKey ?? "เดาไม่ได้"}`);
  console.log(`ยูนิตไม่ซ้ำ: ${idx.byUnit.size}   Holding: ${idx.holding.size}`);
  const tally = Object.entries(idx.statuses).sort((a, b) => b[1] - a[1]);
  if (tally.length) { console.log("\nสถานะ:"); for (const [k, v] of tally) console.log(`  ${String(v).padStart(5)}  ${k}`); }

  writeFileSync(OUT, JSON.stringify({
    project: PROJECT, rows: rows.length, columns,
    unitKey: idx.unitKey, statusKey: idx.statusKey,
    statuses: idx.statuses, holdingUnits: [...idx.holding].slice(0, 200),
    samples: rows.slice(0, SAMPLES).map(maskRow),
  }, null, 2));
  log(`เขียนรายงานแล้ว: ${OUT}`);
} catch (err) {
  console.error("ล้มเหลว:", err?.message || err);
  process.exit(2);
}
