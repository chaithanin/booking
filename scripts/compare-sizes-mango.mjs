#!/usr/bin/env node
/**
 * เทียบ "พื้นที่ห้อง" สามแหล่ง แล้วออกเป็นไฟล์ Excel
 *
 *   MANGO_USER=… MANGO_PASS=… BOOKING_TOKEN=… OUT=/tmp/compare.xlsx node scripts/compare-sizes-mango.mjs
 *
 * **อ่านอย่างเดียว ไม่เขียนอะไรทั้งฝั่ง Mango และฝั่ง Booking**
 *
 * สามแหล่งที่เอามาเทียบ
 *   1. Booking      — ขนาดที่เก็บในระบบจอง (ที่ลูกค้าเห็น)
 *   2. Mango ผังโครงการ  — ช่อง land_space_final ของ mapeditor/mapdata (ตัวที่ซิงก์ใช้)
 *   3. Mango ชุดธุรกรรม  — ช่อง land_space ของ All_Transaction_Data
 *   4. แผ่น ROOM LAYOUT PLAN — เฉพาะ LOVEIT ที่มีรายการแบบห้องในรีโป (ถือเป็นตัวจริง)\n *\n * แผ่นแรกของไฟล์คือ "แก้ที่ Mango" — รายการที่เอาไปแก้ได้เลยว่าห้องไหนต้องเป็นเท่าไหร่
 *
 * สองชุดของ Mango ไม่ตรงกันเองอยู่แล้ว เช่น LOVEIT A115 ผังบอก 52 ชุดธุรกรรมบอก 50
 * ไฟล์นี้จึงแยกคอลัมน์ให้เห็นทั้งคู่ ไม่รวบเป็นค่าเดียว
 *
 * env:
 *   MANGO_USER, MANGO_PASS           บัญชี Mango (อ่านอย่างเดียวก็พอ)
 *   MANGO_BASE_URL, MANGO_MAINCODE   ค่าเริ่มต้น production.re / MG1
 *   BOOKING_TOKEN                    หรือ BOOKING_USER + BOOKING_PASSWORD
 *   PROJECTS="Project LOVEIT"        จำกัดโครงการ (คั่นด้วยจุลภาค) ไม่ใส่ = ทุกโครงการ
 *   ROOMS="A819,A820"                พิมพ์ห้องที่ระบุออกมาบนจอด้วย ไม่ต้องเปิดไฟล์ Excel
 *   OUT=/tmp/compare-sizes.xlsx      ที่เก็บไฟล์ Excel
 */
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { analyzeUnits, indexMapStatuses, mangoRowsToBooking, mapDataRows, projectCodesFor } from "./lib/mangoProbe.mjs";
import { writeXlsx } from "./lib/xlsx.mjs";
import { credentialProblem, mangoCredentialProblem } from "./lib/bookingAuth.mjs";
import { promptMissingCredentials } from "./lib/promptCredentials.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
// ค่าที่ไม่ได้ให้มาทาง environment จะถูกถามตอนรัน (เฉพาะเมื่อรันจากหน้าจอ) — รหัสผ่านไม่แสดงขณะพิมพ์
const creds = await promptMissingCredentials({
  mangoUser: env("MANGO_USER"), mangoPass: env("MANGO_PASS"), bookingUser: env("BOOKING_USER"), bookingPassword: env("BOOKING_PASSWORD"), bookingToken: env("BOOKING_TOKEN"),
});
const BOOKING_TOKEN = creds.bookingToken;
const BOOKING_USER = creds.bookingUser;
const BOOKING_PASSWORD = creds.bookingPassword;
const ROOMS = env("ROOMS").split(/[,\s]+/).filter(Boolean);
const MANGO_USER = creds.mangoUser;
const MANGO_PASS = creds.mangoPass;
const PROJECTS = env("PROJECTS") ? env("PROJECTS").split(",").map((s) => s.trim()).filter(Boolean) : null;
const OUT = env("OUT", "/tmp/compare-sizes.xlsx");

const log = (...a) => console.log(new Date().toISOString(), ...a);
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return isNaN(n) || n <= 0 ? null : n; };
const round = (n) => (n === null ? null : Math.round(n * 100) / 100);

const mangoProblem = mangoCredentialProblem({ user: MANGO_USER, password: MANGO_PASS });
if (mangoProblem) { console.error(mangoProblem); process.exit(2); }
const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}

async function callBooking(path, init = {}, token) {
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

/** รหัสห้องแบบเทียบได้ — ตัดตัวอักษรนำหน้าและช่องว่างออก (A115 กับ 115 คือห้องเดียวกัน) */
const comparable = (v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^[A-Z]+/, "");

try {
  // ---------- 1. Mango ----------
  const mango = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: MANGO_USER, password: MANGO_PASS, maincode: env("MANGO_MAINCODE") || undefined });
  const auth = await mango.login();
  log(`Mango: เข้าระบบแล้ว (${auth.method}, ${auth.maincode})`);

  const datasets = await mango.fetchDatasets();
  const study = analyzeUnits(datasets);
  const { rows: mangoRows } = mangoRowsToBooking(study.preview, { onlyProjects: PROJECTS });
  log(`Mango ชุดธุรกรรม: ${mangoRows.length} ห้อง`);

  // พื้นที่จากหน้าผังโครงการ (land_space_final) — ดึงทีละรหัสโครงการ
  // เฉพาะโครงการที่ขอมา — ดูเหตุผลที่ projectCodesFor ใน lib/mangoProbe
  const picked = projectCodesFor(study.rooms, PROJECTS);
  if (picked.unknown.length) {
    log(`⚠ ไม่พบโครงการใน Mango: ${picked.unknown.join(", ")}`);
    log(`   ชื่อโครงการที่ Mango มี: ${picked.available.join(" · ") || "(ไม่มี)"}`);
  }
  if (PROJECTS && !picked.matched.length) throw new Error("ไม่มีโครงการที่ขอมาตรงกับ Mango สักรายการ — หยุดไว้ก่อน");
  const codes = picked.codes;
  const mapSizeByBuildingCode = new Map();
  const mapSizeByCode = new Map();
  let mapSizeKey = "";
  for (const code of codes) {
    try {
      const idx = indexMapStatuses(mapDataRows(await mango.fetchMapData(code)));
      mapSizeKey = mapSizeKey || idx.sizeKey || "";
      for (const [k, v] of idx.sizeByBuildingCode) mapSizeByBuildingCode.set(k, v);
      for (const [k, v] of idx.sizeByCode) if (!mapSizeByCode.has(k)) mapSizeByCode.set(k, v);
    } catch (e) {
      log(`  ⚠ ดึงผังโครงการ ${code} ไม่ได้: ${e.message}`);
    }
  }
  log(`Mango ผังโครงการ: พื้นที่ ${mapSizeByBuildingCode.size} ห้อง (ช่อง "${mapSizeKey || "—"}")`);

  // ---------- 2. Booking ----------
  let token = BOOKING_TOKEN;
  if (!token) {
    const login = await callBooking("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }
  const byId = new Map();
  for (const project of PROJECTS ?? [""]) {
    for (let page = 1; ; page++) {
      const qs = new URLSearchParams({ page: String(page), limit: "500", ...(project ? { project } : {}) });
      const res = await callBooking(`/api/admin/rooms/list?${qs}`, {}, token);
      const batch = res?.data ?? [];
      for (const r of batch) if (r?.id) byId.set(r.id, r);
      if (page >= (res?.pages ?? 1) || batch.length === 0) break;
    }
  }
  const bookingRooms = [...byId.values()];
  log(`Booking: ${bookingRooms.length} ห้อง`);

  // ---------- 3. แผ่น ROOM LAYOUT PLAN (เฉพาะ LOVEIT) ----------
  const typesPath = resolve(here, "data/loveit-room-types.json");
  const suffixPath = resolve(here, "data/loveit-unit-suffix-types.json");
  const typeFile = existsSync(typesPath) ? JSON.parse(readFileSync(typesPath, "utf8")) : null;
  const suffixMap = existsSync(suffixPath) ? JSON.parse(readFileSync(suffixPath, "utf8"))?.map ?? null : null;
  const planSize = (room) => {
    if (!typeFile || String(room.Project ?? "").trim().toLowerCase() !== String(typeFile.project ?? "").trim().toLowerCase()) return null;
    const b = String(room.Building ?? "").trim().toUpperCase();
    const named = suffixMap?.[b]?.[String(room.Room ?? "").trim().slice(-2)];
    if (!named) return null;
    const hit = (typeFile.types ?? []).find((t) => String(t.building).toUpperCase() === b && String(t.type).toLowerCase() === String(named).toLowerCase());
    return hit ? { sqm: num(hit.sqm), type: `${b} · ${hit.type}` } : null;
  };

  // ---------- 4. เทียบ ----------
  const mangoByKey = new Map();
  for (const m of mangoRows) mangoByKey.set(`${String(m.Project ?? "").trim().toLowerCase()}::${comparable(m.Room)}`, m);

  const header = [
    "โครงการ", "ตึก", "ชั้น", "ห้อง",
    "Booking (ตร.ม.)", "Mango ผังโครงการ", "Mango ชุดธุรกรรม", "แผ่น ROOM LAYOUT",
    "แบบห้องตามแผ่น", "ต่างกันตรงไหน",
  ];
  const all = [];
  let onlyInBooking = 0;
  for (const r of bookingRooms) {
    const key = `${String(r.Project ?? "").trim().toLowerCase()}::${comparable(r.Room)}`;
    const m = mangoByKey.get(key);
    if (!m) onlyInBooking++;
    const bKey = `${String(r.Building ?? "").trim().toUpperCase()}::${comparable(r.Room)}`;
    const mapSize = round(mapSizeByBuildingCode.has(bKey) ? mapSizeByBuildingCode.get(bKey) : mapSizeByCode.get(comparable(r.Room)) ?? null);
    const txSize = round(m ? num(m.Size) : null);
    const bookSize = round(num(r.SizeValue ?? r.Size));
    const plan = planSize(r);
    const planSqm = round(plan?.sqm ?? null);

    const diffs = [];
    const differs = (a, b) => a !== null && b !== null && Math.abs(a - b) >= 0.5;
    if (!m) diffs.push("ไม่มีใน Mango");
    if (differs(bookSize, mapSize)) diffs.push("Booking ≠ ผังโครงการ");
    if (differs(bookSize, txSize)) diffs.push("Booking ≠ ชุดธุรกรรม");
    if (differs(mapSize, txSize)) diffs.push("Mango สองชุดไม่ตรงกันเอง");
    if (differs(bookSize, planSqm)) diffs.push("Booking ≠ แผ่น");
    if (bookSize === null) diffs.push("Booking ไม่มีขนาด");

    all.push([
      r.Project ?? "", r.Building ?? "", r.Floor ?? "", r.Room ?? "",
      bookSize, mapSize, txSize, planSqm, plan?.type ?? "", diffs.join(" · "),
    ]);
  }
  all.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])) || String(a[3]).localeCompare(String(b[3])));

  const diffRows = all.filter((row) => row[9]);

  /**
   * แผ่น "แก้ที่ Mango" — รายการที่เอาไปแก้ได้เลย ไม่ต้องตีความอีกรอบ
   *
   * แผ่น ROOM LAYOUT PLAN เป็นตัวจริง (ระบบจองแก้ให้ตรงแผ่นไปแล้ว) ตรงนี้จึงเทียบ
   * "Mango ผังโครงการ" กับแผ่น แล้วบอกว่าห้องไหนต้องเป็นเท่าไหร่
   *
   * **สคริปต์นี้ไม่เขียนอะไรฝั่ง Mango** ได้แค่ไฟล์ให้คนไปแก้เอง
   */
  const fixHeader = ["โครงการ", "ตึก", "ชั้น", "ห้อง", "Mango ตอนนี้", "ควรเป็น (ตามแผ่น)", "ต่าง", "แบบห้องตามแผ่น", "หมายเหตุ"];
  const fixRows = [];
  for (const row of all) {
    const [project, building, floor, room, , mapSize, , planSqm, planType] = row;
    if (planSqm === null) continue; // ไม่มีแผ่นให้เทียบ ก็ไม่รู้ว่าอะไรถูก
    if (mapSize === null) {
      fixRows.push([project, building, floor, room, null, planSqm, null, planType, "Mango ไม่มีห้องนี้"]);
      continue;
    }
    const gap = round(mapSize - planSqm);
    if (Math.abs(gap) < 0.5) continue;
    fixRows.push([project, building, floor, room, mapSize, planSqm, gap, planType, ""]);
  }

  // สรุปให้เห็นว่าแต่ละตึกต้องแก้กี่ห้อง และต่างกันแบบไหนบ้าง — ตัวเลขรวมอย่างเดียวเอาไปวางแผนงานไม่ได้
  const fixByBuilding = new Map();
  for (const row of fixRows) {
    const k = `${row[0]}||${row[1]}`;
    if (!fixByBuilding.has(k)) fixByBuilding.set(k, { project: row[0], building: row[1], fix: 0, missing: 0 });
    const f = fixByBuilding.get(k);
    if (row[8]) f.missing++;
    else f.fix++;
  }
  if (fixRows.length) {
    console.log(`\nต้องแก้ที่ Mango ${fixRows.length} ห้อง (เทียบกับแผ่น ROOM LAYOUT PLAN)`);
    console.log("โครงการ".padEnd(26), "ตึก".padEnd(6), "ขนาดไม่ตรง".padStart(12), "Mango ไม่มีห้อง".padStart(16));
    for (const f of [...fixByBuilding.values()].sort((a, b) => a.project.localeCompare(b.project) || a.building.localeCompare(b.building))) {
      console.log(String(f.project).padEnd(26), String(f.building).padEnd(6), String(f.fix).padStart(12), String(f.missing).padStart(16));
    }
    const missing = fixRows.filter((r) => r[8]);
    if (missing.length) console.log(`   ห้องที่ Mango ไม่มี: ${missing.map((r) => r[3]).join(", ")}`);
  }


  // สรุปต่อโครงการ+ตึก
  const summary = new Map();
  for (const row of all) {
    const k = `${row[0]}||${row[1]}`;
    if (!summary.has(k)) summary.set(k, { project: row[0], building: row[1], total: 0, diff: 0, noMango: 0, mangoSelf: 0 });
    const s = summary.get(k);
    s.total++;
    if (row[9]) s.diff++;
    if (row[9].includes("ไม่มีใน Mango")) s.noMango++;
    if (row[9].includes("Mango สองชุด")) s.mangoSelf++;
  }

  // นับว่าที่ "ต่างกัน" นั้นต่างเพราะอะไร — ตัวเลขรวมอย่างเดียวบอกไม่ได้ว่าเป็นข้อมูลขาดหรือขนาดไม่ตรงจริง
  const reasonTally = new Map();
  for (const row of all) for (const r of String(row[9]).split(" · ").filter(Boolean)) reasonTally.set(r, (reasonTally.get(r) ?? 0) + 1);
  const reasonRows = [...reasonTally.entries()].sort((a, b) => b[1] - a[1]);

  // มีค่าในแต่ละคอลัมน์กี่ห้อง — ถ้าคอลัมน์ไหนว่างทั้งหมดแปลว่าดึงข้อมูลไม่ได้ ไม่ใช่ว่าตรงกัน
  const filled = (i) => all.filter((r) => r[i] !== null && r[i] !== "").length;
  const coverage = [
    ["Booking", filled(4)],
    ["Mango ผังโครงการ", filled(5)],
    ["Mango ชุดธุรกรรม", filled(6)],
    ["แผ่น ROOM LAYOUT", filled(7)],
  ];

  // ดูห้องที่สงสัยเป็นรายตัวบนจอ ไม่ต้องเปิดไฟล์ Excel — เช่น ROOMS="A819,A820"
  if (ROOMS.length) {
    // ขอ "A719" ต้องได้ตึก A ตึกเดียว — ทุกตึกใช้เลขห้องชุดเดียวกัน ถ้าตัดตัวอักษรทิ้งจะได้มาทั้ง 4 ตึก
    // ใส่มาเป็นเลขล้วน ("719") ค่อยถือว่าถามทุกตึก
    const exact = (v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const matches = (row, asked) => {
      const a = exact(asked);
      if (/^[A-Z]/.test(a)) return exact(row[3]) === a || `${exact(row[1])}${comparable(row[3])}` === a;
      return comparable(row[3]) === comparable(a);
    };
    const picked = all.filter((row) => ROOMS.some((c) => matches(row, c)));
    console.log(`\nห้องที่ขอดูเป็นรายตัว (${picked.length} ห้อง จาก ${ROOMS.length} รหัสที่ระบุ)`);
    console.log(["ห้อง", "Booking", "ผังโครงการ", "ชุดธุรกรรม", "แผ่น"].map((h, i) => h.padStart(i ? 12 : 8)).join(""), "  แบบห้อง · ต่างกันตรงไหน");
    for (const row of picked) {
      const cells = [row[3], row[4], row[5], row[6], row[7]].map((v, i) => String(v ?? "—").padStart(i ? 12 : 8)).join("");
      console.log(cells, ` ${row[8] || "—"}${row[9] ? " · " + row[9] : ""}`);
    }
    const missing = ROOMS.filter((c) => !picked.some((row) => matches(row, c)));
    if (missing.length) console.log(`   ไม่พบในระบบจอง: ${missing.join(", ")}`);
  }

  writeXlsx(OUT, [
    { name: "แก้ที่ Mango", rows: [fixHeader, ...fixRows] },
    { name: "ต่างกัน", rows: [header, ...diffRows] },
    { name: "ทั้งหมด", rows: [header, ...all] },
    {
      name: "สรุปเหตุผล",
      rows: [
        ["มีข้อมูลกี่ห้อง (จากทั้งหมด " + all.length + ")"],
        ...coverage.map(([k, v]) => [k, v]),
        [],
        ["ต่างกันเพราะอะไร", "จำนวนห้อง"],
        ...reasonRows,
      ],
    },
    {
      name: "สรุป",
      rows: [
        ["โครงการ", "ตึก", "ห้องทั้งหมด", "ต่างกัน", "ไม่มีใน Mango", "Mango สองชุดไม่ตรงกันเอง"],
        ...[...summary.values()].sort((a, b) => a.project.localeCompare(b.project) || a.building.localeCompare(b.building))
          .map((s) => [s.project, s.building, s.total, s.diff, s.noMango, s.mangoSelf]),
      ],
    },
  ]);

  console.log("");
  log(`เทียบแล้ว ${all.length} ห้อง · ต่างกัน ${diffRows.length} ห้อง · ไม่มีใน Mango ${onlyInBooking} ห้อง`);
  console.log("\nสรุปต่อตึก");
  console.log("โครงการ".padEnd(28), "ตึก".padEnd(10), "ทั้งหมด".padStart(8), "ต่างกัน".padStart(8), "Mango ไม่ตรงกันเอง".padStart(20));
  for (const s of [...summary.values()].sort((a, b) => a.project.localeCompare(b.project) || a.building.localeCompare(b.building))) {
    console.log(String(s.project).padEnd(28), String(s.building).padEnd(10), String(s.total).padStart(8), String(s.diff).padStart(8), String(s.mangoSelf).padStart(20));
  }
  console.log("\nมีข้อมูลกี่ห้อง (จากทั้งหมด " + all.length + ")");
  for (const [k, v] of coverage) console.log(" ", k.padEnd(22), String(v).padStart(6), v === 0 ? "  ← ว่างทั้งหมด แปลว่าดึงข้อมูลไม่ได้ ไม่ใช่ว่าตรงกัน" : "");
  console.log("\nต่างกันเพราะอะไร");
  for (const [k, v] of reasonRows) console.log(" ", k.padEnd(34), String(v).padStart(6));

  console.log("");
  log(`เขียนไฟล์แล้ว: ${OUT}`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
