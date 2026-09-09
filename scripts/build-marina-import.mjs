// สร้างไฟล์นำเข้าห้อง MARINA GOLDEN BAY VICTORIA ให้ "ครบทุกคอลัมน์" จากชีตจริง + ไฟล์สถานะล่าสุด
//
// ใช้:
//   node scripts/build-marina-import.mjs ~/rooms.csv
//   node scripts/build-marina-import.mjs ~/rooms.csv --status scripts/data/marina-status-2026-09-09.csv --out marina-rooms-import.csv
//
// - อ่านชีตห้อง (rooms.csv ที่ export จาก Google Sheet หรือ rooms.json) แล้วเลือกเฉพาะแถวโครงการ Marina
// - คงราคา TC/FQ/TQ, Type, Size, View, Quota, Payment, ข้อมูลลูกค้า ตามชีต (ตัดเครื่องหมาย , ในราคาให้เป็นตัวเลข)
// - ทับสถานะด้วยไฟล์สถานะล่าสุด (Sold → Booked, Reserved, Available)
// - เติม Floor จากเลขห้องถ้าชีตเว้นว่าง (927 → ชั้น 9, 1004 → ชั้น 10)
// - รายงานห้องที่อยู่ในไฟล์สถานะแต่ไม่มีในชีต (ไม่ใส่ในไฟล์ผลลัพธ์ เว้นแต่ใส่ --include-missing)
// จากนั้นนำเข้าด้วย:  node scripts/import-rooms.mjs marina-rooms-import.csv --url https://booking.chaithanin.com --user admin --password '...' --update-only
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const sheetFile = args.find((a) => !a.startsWith("--") && (a.endsWith(".csv") || a.endsWith(".json")));
if (!sheetFile) {
  console.error("ต้องระบุไฟล์ชีต (.csv หรือ .json) เช่น  node scripts/build-marina-import.mjs ~/rooms.csv");
  process.exit(1);
}
const here = dirname(fileURLToPath(import.meta.url));
const statusFile = opt("status", join(here, "data", "marina-status-2026-09-09.csv"));
const outFile = opt("out", "marina-rooms-import.csv");
const PROJECT = "MARINA GOLDEN BAY VICTORIA";
const OUT_COLUMNS = ["A", "Building", "Floor", "Room", "Status", "Size", "View", "Price TC", "Price FQ", "Price TQ", "Type", "Note", "Customer", "Mobile", "Sale", "Agency", "Quota", "Payment", "Booking ID"];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); if (row.some((v) => v.trim() !== "")) rows.push(row); }
  const [header, ...body] = rows;
  const keys = header.map((h) => h.replace(/^﻿/, "").trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}
const readRows = (file) => {
  const raw = readFileSync(file, "utf8");
  if (file.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : Array.isArray(parsed?.data) ? parsed.data : [];
  }
  return parseCsv(raw);
};
const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/[\s_]+/g, "");
const get = (row, ...names) => {
  const wanted = names.map(norm);
  for (const [k, v] of Object.entries(row)) if (wanted.includes(norm(k))) return String(v ?? "").trim();
  return "";
};
const num = (v) => {
  const n = Number(String(v ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : "";
};
const csvCell = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const floorOf = (room) => {
  const m = String(room).replace(/\s+/g, "").match(/^(\d+)$/);
  if (!m || m[1].length < 3) return "";
  return String(Number(m[1].slice(0, -2)));
};
const mapStatus = (s) => {
  const v = norm(s);
  if (["sold", "booked", "ขายแล้ว"].includes(v)) return "Booked";
  if (["reserved", "reserve", "จอง", "จองแล้ว"].includes(v)) return "Reserved";
  if (["available", "ว่าง", ""].includes(v)) return "Available";
  if (v === "pending") return "Pending";
  if (["waitingpayment", "waitpayment"].includes(v)) return "Waiting Payment";
  return s;
};

// 1) แถว Marina จากชีต
const sheet = readRows(sheetFile);
const marina = sheet.filter((r) => /marina/i.test(get(r, "A", "Project", "project")));
const byRoom = new Map();
for (const r of marina) {
  const room = get(r, "Room").replace(/\s+/g, "");
  if (!room) continue;
  const rec = {
    A: PROJECT,
    Building: get(r, "Building"),
    Floor: get(r, "Floor") || floorOf(room),
    Room: room,
    Status: mapStatus(get(r, "Status")),
    Size: get(r, "Size"),
    View: get(r, "View"),
    "Price TC": num(get(r, "Price TC", "PriceTC", "TC")),
    "Price FQ": num(get(r, "Price FQ", "PriceFQ", "FQ")),
    "Price TQ": num(get(r, "Price TQ", "PriceTQ", "TQ")),
    Type: get(r, "Type"),
    Note: get(r, "Note"),
    Customer: get(r, "Customer", "Customer Name"),
    Mobile: get(r, "Mobile"),
    Sale: get(r, "Sale", "Sale Name"),
    Agency: get(r, "Agency", "Agency Name"),
    Quota: get(r, "Quota"),
    Payment: get(r, "Payment"),
    "Booking ID": get(r, "Booking ID", "BookingID"),
  };
  // ถ้ามีราคาบางช่องหาย ให้ใช้ราคาที่มีเติมช่องที่ว่าง (เหมือนตอนนำเข้า)
  const anyPrice = rec["Price TC"] || rec["Price FQ"] || rec["Price TQ"] || num(get(r, "Price"));
  for (const k of ["Price TC", "Price FQ", "Price TQ"]) if (!rec[k]) rec[k] = anyPrice;
  if (byRoom.has(room)) console.warn(`เตือน: ห้อง ${room} ซ้ำในชีต ใช้แถวหลังสุด`);
  byRoom.set(room, rec);
}

// 2) ทับสถานะจากไฟล์สถานะล่าสุด
let statusRows = [];
if (existsSync(statusFile)) statusRows = readRows(statusFile);
else console.warn(`ไม่พบไฟล์สถานะ ${statusFile} — ใช้สถานะตามชีตเท่านั้น`);
const missing = [];
let statusApplied = 0;
for (const s of statusRows) {
  const room = get(s, "Room").replace(/\s+/g, "");
  if (!room) continue;
  const rec = byRoom.get(room);
  const status = mapStatus(get(s, "Status"));
  if (rec) { rec.Status = status; statusApplied++; }
  else missing.push({ room, status });
}
if (flag("include-missing")) {
  for (const m of missing) byRoom.set(m.room, { A: PROJECT, Building: "", Floor: floorOf(m.room), Room: m.room, Status: m.status, "Price TC": "", "Price FQ": "", "Price TQ": "" });
}

// 3) เขียนไฟล์ เรียงตามชั้น → เลขห้อง
const rows = [...byRoom.values()].sort((a, b) => (Number(a.Floor) - Number(b.Floor)) || a.Room.localeCompare(b.Room, undefined, { numeric: true }));
const lines = [OUT_COLUMNS.join(","), ...rows.map((r) => OUT_COLUMNS.map((c) => csvCell(String(r[c] ?? ""))).join(","))];
writeFileSync(outFile, "﻿" + lines.join("\r\n") + "\r\n", "utf8");

const count = (fn) => rows.filter(fn).length;
console.log(`ชีต: ${sheet.length} แถว → Marina ${marina.length} แถว (${byRoom.size} ห้อง)`);
console.log(`สถานะจากไฟล์ล่าสุด: ใช้ได้ ${statusApplied} ห้อง${missing.length ? `, ไม่มีในชีต ${missing.length} ห้อง` : ""}`);
console.log(`ผลลัพธ์ ${outFile}: ${rows.length} ห้อง | Booked ${count((r) => r.Status === "Booked")} / Reserved ${count((r) => r.Status === "Reserved")} / Available ${count((r) => r.Status === "Available")}`);
const noPrice = rows.filter((r) => !r["Price TC"]);
const noType = rows.filter((r) => !r.Type);
if (noPrice.length) console.log(`เตือน: ยังไม่มีราคา ${noPrice.length} ห้อง เช่น ${noPrice.slice(0, 10).map((r) => r.Room).join(", ")}`);
if (noType.length) console.log(`เตือน: ยังไม่มี Type ${noType.length} ห้อง เช่น ${noType.slice(0, 10).map((r) => r.Room).join(", ")}`);
if (missing.length) console.log(`ห้องในไฟล์สถานะที่ไม่พบในชีต (ตรวจเลขห้องในชีต หรือใส่ --include-missing เพื่อสร้างห้องแบบยังไม่มีราคา): ${missing.slice(0, 30).map((m) => m.room).join(", ")}${missing.length > 30 ? ` … (รวม ${missing.length} ห้อง)` : ""}`);
