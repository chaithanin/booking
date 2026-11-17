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
import { readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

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

/* ───────────────────────── อ่าน .xlsx ───────────────────────── */

/**
 * แตกไฟล์ ZIP เป็น Map<ชื่อไฟล์, Buffer> — รองรับ method 0 (เก็บดิบ) และ 8 (deflate) ซึ่งเป็นสองแบบที่ Excel ใช้
 * อ่านจากสารบัญท้ายไฟล์ (central directory) เพราะ local header ของไฟล์ที่ Excel เขียนบางทีไม่มีขนาดกำกับ
 */
export function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65535; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("ไม่ใช่ไฟล์ ZIP/XLSX (หาสารบัญท้ายไฟล์ไม่เจอ)");
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error("สารบัญ ZIP เสีย");
    const method = buf.readUInt16LE(at + 10);
    const packed = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    const dataAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataAt, dataAt + packed);
    if (method === 0) files.set(name, Buffer.from(raw));
    else if (method === 8) files.set(name, inflateRawSync(raw));
    else throw new Error(`ZIP ใช้วิธีบีบอัดที่ไม่รองรับ (method ${method}) ในไฟล์ ${name}`);
    at += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const unescapeXml = (s) =>
  String(s ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** ข้อความในก้อน <si> / <is> — ต่อทุก <t> เข้าด้วยกัน (ข้อความหลายรูปแบบถูกแบ่งเป็นหลายท่อน) ข้ามคำอ่าน <rPh> */
const textOf = (xml) => {
  const body = String(xml ?? "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of body.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) out += unescapeXml(m[1] ?? "");
  return out;
};

/** "BC" → 54 (เลขคอลัมน์เริ่มที่ 0) */
const columnIndex = (letters) => [...letters].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;

/**
 * อ่านแผ่นงานแรกของไฟล์ .xlsx เป็น array ของ array (ทุกช่องเป็นข้อความ ช่องว่าง = "")
 * ไม่ตีความรูปแบบตัวเลข/วันที่ — ผู้เรียกแปลงเองตามความหมายของคอลัมน์
 * @param {string|Buffer} source ที่อยู่ไฟล์ หรือเนื้อไฟล์
 */
export function readXlsxRows(source) {
  const files = unzip(Buffer.isBuffer(source) ? source : readFileSync(source));
  const sheetName = files.has("xl/worksheets/sheet1.xml") ? "xl/worksheets/sheet1.xml"
    : [...files.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error("ไฟล์ .xlsx ไม่มีแผ่นงาน");
  const shared = files.has("xl/sharedStrings.xml")
    ? [...files.get("xl/sharedStrings.xml").toString("utf8").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1]))
    : [];
  const xml = files.get(sheetName).toString("utf8");
  const rows = [];
  for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNo = Number((rowMatch[1].match(/\br="(\d+)"/) ?? [])[1]) || rows.length + 1;
    const row = [];
    for (const cell of (rowMatch[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (cell[1].match(/\br="([A-Z]+)\d+"/) ?? [])[1];
      const type = (cell[1].match(/\bt="([^"]+)"/) ?? [])[1];
      const inner = cell[2] ?? "";
      const v = (inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) ?? [])[1];
      let value = "";
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = textOf(inner);
      else if (v !== undefined) value = unescapeXml(v);
      const col = ref ? columnIndex(ref) : row.length;
      while (row.length < col) row.push("");
      row[col] = value;
    }
    while (rows.length < rowNo - 1) rows.push([]);
    rows[rowNo - 1] = row;
  }
  return rows;
}
