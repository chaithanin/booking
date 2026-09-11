#!/usr/bin/env node
/**
 * แปลงไฟล์ที่ mango-re-probe.mjs สร้าง (<OUT>-units-preview.csv) เป็นไฟล์นำเข้าห้องของ Booking
 *
 *   node scripts/mango-to-booking.mjs mango-probe-report-units-preview.csv
 *
 * ตัวเลือก (env):
 *   OUT            ไฟล์ผลลัพธ์ (ค่าเริ่มต้น: <ไฟล์ต้นทาง>-booking.csv)
 *   PROJECTS       จำกัดโครงการ คั่นด้วย , เช่น "OLYMPUS,Project LOVEIT" (ชื่อฝั่ง Booking)
 *   WITH_CUSTOMER  1 = ใส่คอลัมน์ Customer / Sale / Booking ID ด้วย (ไฟล์จาก probe ปิดบังชื่อไว้ ต้องรัน probe ด้วย SAMPLES=0 แล้วดึงเอง)
 *
 * ไฟล์ผลลัพธ์นำไปอัปโหลดที่ Room Management → Import ได้เลย (แนะนำโหมด "Update existing only" รอบแรก
 * เพื่อไม่ให้สร้างห้องใหม่โดยไม่ตั้งใจ) ระบบจะเติมรหัสตึกนำหน้าให้เองเมื่อเลขห้องซ้ำข้ามตึก (101 → A101)
 *
 * หมายเหตุ: Mango ไม่มี ขนาดห้อง / วิว / ทิศ / โควตา / เอเจนซี่ / เบอร์โทร / รูป
 * คอลัมน์เหล่านี้จะไม่อยู่ในไฟล์ ค่าที่มีอยู่แล้วใน Booking จึงไม่ถูกทับ
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mangoRowsToBooking, toCsv } from "./lib/mangoProbe.mjs";

const src = process.argv[2];
if (!src) { console.error("usage: node scripts/mango-to-booking.mjs <units-preview.csv>"); process.exit(2); }
const out = (process.env.OUT || "").trim() || src.replace(/\.csv$/i, "") + "-booking.csv";
const onlyProjects = (process.env.PROJECTS || "").trim() ? process.env.PROJECTS.split(",").map((s) => s.trim()).filter(Boolean) : null;
const includeCustomer = ["1", "true", "yes"].includes((process.env.WITH_CUSTOMER || "").toLowerCase());

/** CSV parser เล็กๆ รองรับค่าที่ครอบด้วย " และมี , ข้างใน */
function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.some((v) => String(v).trim() !== "")).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const input = parseCsv(readFileSync(src, "utf8"));
const { rows, skipped } = mangoRowsToBooking(input, { includeCustomer, onlyProjects });
writeFileSync(out, toCsv(rows));

const byProject = {};
for (const r of rows) byProject[r.Project] = (byProject[r.Project] || 0) + 1;
console.log(`อ่าน ${input.length} แถว → เขียน ${rows.length} แถว: ${out}`);
console.log("แยกตามโครงการ:", JSON.stringify(byProject));
if (skipped.otherProject) console.log(`ข้ามโครงการอื่น ${skipped.otherProject} แถว (PROJECTS=${onlyProjects.join(",")})`);
if (skipped.noRoom) console.log(`ข้ามแถวที่ไม่มีรหัสห้อง ${skipped.noRoom} แถว`);
if (skipped.unmappedProject) console.log(`⚠ มี ${skipped.unmappedProject} แถวที่ชื่อโครงการยังไม่มีในตารางแปลง (ใช้ชื่อเดิมจาก Mango)`);
console.log("ถัดไป: Room Management → Import → เลือกไฟล์นี้ → โหมด Update existing only แล้วตรวจ preview ก่อนกดนำเข้า");
