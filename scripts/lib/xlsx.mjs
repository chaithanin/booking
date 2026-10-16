/**
 * เขียนไฟล์ .xlsx โดยไม่พึ่ง dependency ใดๆ
 *
 * โครงการมี exceljs/xlsx อยู่ใน dependencies แล้วก็จริง แต่สคริปต์ชุดนี้ตั้งใจให้รันได้
 * โดยไม่ต้อง npm install — Cloud Shell ที่ใช้รันมีดิสก์จำกัดและเคยเต็มจน npm ล้มมาแล้ว
 * ไฟล์นี้จึงเขียน ZIP + XML เองด้วยของที่ติดมากับ Node
 *
 * .xlsx คือไฟล์ ZIP ที่ข้างในเป็น XML — เก็บแบบไม่บีบอัด (method 0) ซึ่ง Excel เปิดได้ปกติ
 * ใช้ inline string จึงไม่ต้องมีตาราง sharedStrings แยก
 */
import { writeFileSync } from "node:fs";

/** ตาราง CRC-32 (มาตรฐานของ ZIP) */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

export function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/** ชื่อคอลัมน์ของ Excel: 1→A, 27→AA */
export function columnName(n) {
  let s = "";
  let i = Math.max(1, Math.floor(n));
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

/** ตัวอักษรที่ XML ห้ามมีดิบๆ — ชื่อโครงการไทยมี & ได้ ต้องแปลงก่อน ไม่งั้นไฟล์เปิดไม่ขึ้น */
export const escapeXml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;")
    // อักขระควบคุมที่ XML 1.0 ไม่รับ (ยกเว้น tab/newline) — ตัดทิ้ง ไม่งั้น Excel ฟ้องไฟล์เสีย
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const cellXml = (ref, value) => {
  if (value === null || value === undefined || value === "") return `<c r="${ref}"/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
};

/** แผ่นงานหนึ่งแผ่นเป็น XML — rows คือ array ของ array (แถวแรกคือหัวตาราง) */
export function sheetXml(rows) {
  const body = (rows ?? []).map((row, r) =>
    `<row r="${r + 1}">${(row ?? []).map((v, c) => cellXml(`${columnName(c + 1)}${r + 1}`, v)).join("")}</row>`,
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${body}</sheetData></worksheet>`;
}

/** สร้างไฟล์ ZIP แบบไม่บีบอัดจากรายการ {name, data:Buffer} */
export function zip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, "utf8");
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0x0800, 6);       // flag: ชื่อไฟล์เป็น UTF-8
    local.writeUInt16LE(0, 8);            // method 0 = เก็บดิบ
    local.writeUInt16LE(0, 10);           // time
    local.writeUInt16LE(0x21, 12);        // date (1980-01-01) — คงที่เพื่อให้ไฟล์เหมือนเดิมทุกครั้งที่สร้าง
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);         // offset ของ local header
    central.push(Buffer.concat([cd, name]));
    offset += local.length + name.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, dir, end]);
}

/**
 * เขียนไฟล์ .xlsx
 * @param {string} path
 * @param {Array<{name: string, rows: Array<Array<string|number|null>>}>} sheets
 */
export function writeXlsx(path, sheets) {
  const list = (sheets ?? []).filter((s) => s && Array.isArray(s.rows));
  if (!list.length) throw new Error("ต้องมีอย่างน้อยหนึ่งแผ่นงาน");
  // ชื่อแผ่นงานของ Excel ห้ามยาวเกิน 31 ตัวและห้ามมี : \ / ? * [ ]
  const safeName = (n, i) => (String(n ?? `Sheet${i + 1}`).replace(/[\\/:?*[\]]/g, "-").slice(0, 31) || `Sheet${i + 1}`);

  const files = [
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
        `</Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
        list.map((s, i) => `<sheet name="${escapeXml(safeName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        `</sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
        `</Relationships>`,
    },
    ...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows) })),
  ];

  writeFileSync(path, zip(files));
  return { sheets: list.length, rows: list.reduce((n, s) => n + s.rows.length, 0) };
}
