#!/usr/bin/env node
/**
 * ดูธุรกรรมล่าสุดต่อยูนิตจาก Mango (Api/Public/LastTransaction) — อ่านอย่างเดียว (GET เท่านั้น)
 * เป็นแหล่งเดียวที่มีสถานะ "Holding" ซึ่งชุด All_Transaction_Data ไม่มี
 *
 *   MANGO_USER=… MANGO_PASS=… PROJECT=list        node scripts/mango-last-transaction.mjs   # ดูรหัสโครงการทั้งหมด
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001     node scripts/mango-last-transaction.mjs   # ดูโครงการเดียว
 *   MANGO_USER=… MANGO_PASS=… PROJECT=all         node scripts/mango-last-transaction.mjs   # ไล่ทุกโครงการ
 *
 * env:
 *   PROJECT        รหัสโครงการ (pre_event2) / "list" / "all" — ค่าเริ่มต้น list
 *   MANGO_MAINCODE ค่าเริ่มต้น MG1
 *   MANGO_BASE_URL ค่าเริ่มต้น https://chaithanin.mangoanywhere.com/production.re
 *   OUT            ไฟล์ JSON ที่จะเขียน (ค่าเริ่มต้น mango-last-transaction.json) — ปิดบังชื่อลูกค้า/เบอร์โทรแล้ว
 *   SAMPLES        จำนวนแถวตัวอย่างในไฟล์ (ค่าเริ่มต้น 5)
 *   RAW            1 = เก็บข้อความดิบที่ endpoint ตอบกลับไว้ในไฟล์ด้วย (เก็บอัตโนมัติเมื่อได้ 0 แถว)
 *
 * พิมพ์: ชื่อคอลัมน์ทั้งหมด, คอลัมน์ที่เดาว่าเป็นรหัสยูนิต/สถานะ, จำนวนแต่ละสถานะ และจำนวนยูนิตที่เป็น Holding
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { indexLastTransaction, lastTransactionRows, maskRow } from "./lib/mangoProbe.mjs";
import { mangoCredentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const PROJECT = env("PROJECT") || env("MANGO_PROJECTS") || "list";
const OUT = env("OUT", "mango-last-transaction.json");
const SAMPLES = Math.max(0, Number(env("SAMPLES", "5")) || 0);
const RAW = ["1", "true", "yes"].includes(env("RAW").toLowerCase());

const mangoProblem = mangoCredentialProblem({ user: USER, password: PASS });
if (mangoProblem) { console.error(mangoProblem); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);

/** ดึงและสรุปโครงการเดียว คืนผลไว้เขียนลงไฟล์ */
async function inspect(client, code) {
  const payload = await client.fetchLastTransaction(code);
  const raw = client.lastResponse();
  const rows = lastTransactionRows(payload);
  const idx = indexLastTransaction(payload);
  const columns = [...new Set(rows.slice(0, 200).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];

  console.log(`\n── โครงการ ${code} ──`);
  console.log(`แถวที่ได้: ${rows.length}   ยูนิตไม่ซ้ำ: ${idx.byUnit.size}   Holding: ${idx.holding.size}`);
  if (!rows.length) {
    // ตอบ 0 แถว — ต้องดูว่า endpoint ส่งอะไรกลับมาจริงๆ ถึงจะรู้ว่ารหัสผิด สิทธิ์ไม่พอ หรือรูปแบบต่าง
    const shape = payload && typeof payload === "object" && !Array.isArray(payload) ? `object keys: ${Object.keys(payload).join(", ") || "(ไม่มี)"}` : `type: ${Array.isArray(payload) ? "array" : typeof payload}`;
    console.log(`ไม่มีข้อมูล — HTTP ${raw.status} ${raw.contentType}`);
    console.log(`payload หลังแกะ envelope: ${shape}`);
    console.log(`ข้อความดิบ 300 ตัวแรก: ${String(raw.body).slice(0, 300).replace(/\s+/g, " ")}`);
  } else {
    console.log(`columns: ${columns.join(", ")}`);
    console.log(`คอลัมน์รหัสยูนิต: ${idx.unitKey ?? "เดาไม่ได้"}   คอลัมน์สถานะ: ${idx.statusKey ?? "เดาไม่ได้"}`);
    const tally = Object.entries(idx.statuses).sort((a, b) => b[1] - a[1]);
    if (tally.length) { console.log("สถานะ:"); for (const [k, v] of tally) console.log(`  ${String(v).padStart(5)}  ${k}`); }
  }

  return {
    project: code, http: raw.status, contentType: raw.contentType, url: raw.url,
    rows: rows.length, columns, unitKey: idx.unitKey, statusKey: idx.statusKey,
    statuses: idx.statuses, holdingUnits: [...idx.holding].slice(0, 200),
    samples: rows.slice(0, SAMPLES).map(maskRow),
    ...(RAW || !rows.length ? { rawBody: String(raw.body).slice(0, 4000) } : {}),
  };
}

try {
  const client = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: USER, password: PASS, maincode: env("MANGO_MAINCODE", "MG1") });
  const info = await client.login();
  log(`login สำเร็จ (${info.method}, maincode=${info.maincode})`);

  const projects = await client.listProjects();
  console.log(`\nโครงการที่บัญชีนี้เห็น (${projects.length}):`);
  for (const p of projects) console.log(`  ${p.code}  ${p.name}`);

  if (PROJECT.toLowerCase() === "list") {
    console.log(`\nเลือกรหัสจากรายการข้างบน แล้วรันซ้ำ เช่น  PROJECT=${projects[0]?.code ?? "2026001"} node scripts/mango-last-transaction.mjs`);
    console.log("หรือใช้ PROJECT=all เพื่อไล่ดูทุกโครงการ");
    writeFileSync(OUT, JSON.stringify({ projects }, null, 2));
    log(`เขียนรายชื่อโครงการแล้ว: ${OUT}`);
    process.exit(0);
  }

  const codes = PROJECT.toLowerCase() === "all" ? projects.map((p) => p.code) : PROJECT.split(",").map((s) => s.trim()).filter(Boolean);
  const results = [];
  for (const code of codes) {
    try { results.push(await inspect(client, code)); }
    catch (e) { console.log(`\n── โครงการ ${code} ──\nเรียกไม่สำเร็จ: ${e?.message || e}`); results.push({ project: code, error: String(e?.message || e) }); }
  }

  writeFileSync(OUT, JSON.stringify({ projects, results }, null, 2));
  log(`เขียนรายงานแล้ว: ${OUT}`);
} catch (err) {
  console.error("ล้มเหลว:", err?.message || err);
  process.exit(2);
}
