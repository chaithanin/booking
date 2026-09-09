#!/usr/bin/env node
// นำเข้าข้อมูลห้องจากไฟล์ CSV/JSON (export จาก Google Sheet เดิม) เข้าฐานข้อมูลผ่าน API
//
// ใช้งาน:
//   node scripts/import-rooms.mjs rooms.csv --url https://booking-xxxx.run.app --user admin --password '...'
//   node scripts/import-rooms.mjs rooms.json --url http://localhost:3000 --user admin --password admin1234 --replace
//   --update-only = อัปเดตเฉพาะห้องที่มีอยู่แล้ว (ไม่สร้างห้องใหม่จากไฟล์)
//
// คอลัมน์ที่รองรับ (ชื่อเดียวกับ Google Sheet): Project, Building, Floor, Room, Status, Size, View, Price, PriceTC,
//   PriceFQ, PriceTQ, Type, Quota, Customer, Mobile, Sale, Agency, Note, BookingID, LastUpdate
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);

if (!file) {
  console.error("ต้องระบุไฟล์ .csv หรือ .json");
  process.exit(1);
}

const url = opt("url", process.env.BOOKING_URL || "http://localhost:3000").replace(/\/$/, "");
const user = opt("user", process.env.BOOKING_USER || "admin");
const password = opt("password", process.env.BOOKING_PASSWORD || "");
const mode = flag("replace") ? "replace" : flag("update-only") ? "update" : "upsert";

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

const raw = readFileSync(file, "utf8");
let rooms;
if (file.toLowerCase().endsWith(".json")) {
  const parsed = JSON.parse(raw);
  rooms = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.data) ? parsed.data : [];
} else {
  rooms = parseCsv(raw);
}
console.log(`อ่านไฟล์ได้ ${rooms.length} แถว → ${url} (mode: ${mode})`);

const login = await fetch(`${url}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: user, password }),
});
if (!login.ok) {
  console.error("ล็อกอินไม่สำเร็จ:", await login.text());
  process.exit(1);
}
const { token } = await login.json();

const res = await fetch(`${url}/api/admin/rooms/import`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify({ rooms, mode }),
});
const body = await res.text();
if (!res.ok) {
  console.error("นำเข้าไม่สำเร็จ:", body);
  process.exit(1);
}
console.log("สำเร็จ:", body);
