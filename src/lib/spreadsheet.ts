/**
 * อ่านไฟล์ที่ผู้ใช้เลือกเข้ามาเป็นแถวข้อมูล (ใช้ในหน้านำเข้าห้อง)
 *
 * ทำไมไม่ใช้ xlsx อ่าน: แพ็กเกจ `xlsx` บน npm ค้างอยู่ที่ 0.18.5 ซึ่งมีช่องโหว่ระดับสูง
 * (prototype pollution GHSA-4r6h-8v6p-xvw6 และ ReDoS GHSA-5pgg-2g8v-p4x9) ทั้งคู่อยู่ในตัวอ่านไฟล์
 * เวอร์ชันที่แก้แล้วเผยแพร่เฉพาะบน cdn.sheetjs.com ไม่ได้อยู่บน npm
 * จึงใช้ exceljs อ่านไฟล์ที่รับมาจากภายนอก ส่วน xlsx ยังใช้ "เขียน" ไฟล์ออกได้ตามเดิม
 * เพราะช่องโหว่ทั้งสองอยู่ในฝั่งอ่าน ไม่ใช่ฝั่งเขียน
 *
 * exceljs โหลดแบบ dynamic import เพื่อไม่ให้ติดไปใน bundle หลัก — ใช้เฉพาะตอนผู้ใช้นำเข้าไฟล์
 * ซึ่งเป็นหน้าที่คนส่วนใหญ่ (รวมผู้เยี่ยมชมหน้าขาย) ไม่ได้เปิด
 */

export type SheetRow = Record<string, unknown>;

/**
 * แยกข้อความ CSV ตาม RFC 4180 — รองรับเครื่องหมายคำพูด คอมมาในเซลล์ และขึ้นบรรทัดใหม่ในเซลล์
 * ("" ในเซลล์ที่มีคำพูดครอบ หมายถึงเครื่องหมายคำพูดหนึ่งตัว)
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, ''); // ตัด BOM ที่ Excel ใส่มา

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(cell); cell = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
    cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** ตัวเลขที่เขียนมาเป็นข้อความให้เป็นตัวเลข ส่วนที่เหลือคงเป็นข้อความ (พฤติกรรมเดียวกับที่ใช้อยู่เดิม) */
const coerce = (v: string): string | number => {
  const t = v.trim();
  if (t === '') return '';
  const n = Number(t.replace(/,/g, ''));
  return t !== '' && Number.isFinite(n) && /^-?[\d,]*\.?\d+$/.test(t) ? n : v;
};

/** แถวตาราง (แถวแรกเป็นหัวคอลัมน์) → รายการ object โดยช่องว่างเป็นสตริงว่าง */
export function rowsToObjects(rows: (string | number | null | undefined)[][]): SheetRow[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => String(h ?? '').trim());
  return body
    .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
    .map((r) => {
      const o: SheetRow = {};
      keys.forEach((k, i) => {
        if (!k) return;
        const raw = r[i];
        o[k] = typeof raw === 'number' ? raw : coerce(String(raw ?? ''));
      });
      return o;
    });
}

/** อ่านไฟล์ .xlsx / .xlsm จาก ArrayBuffer — ใช้แผ่นงานแรก */
export async function readWorkbook(buffer: ArrayBuffer): Promise<SheetRow[]> {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: (string | number | null)[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as unknown[]; // index 0 ไม่ถูกใช้
    rows.push(values.slice(1).map((v) => cellText(v)));
  });
  return rowsToObjects(rows);
}

/** ค่าของเซลล์ให้เป็นข้อความ/ตัวเลข — เซลล์สูตรและ rich text ของ exceljs เป็น object */
function cellText(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const o = v as { result?: unknown; text?: unknown; richText?: { text?: string }[]; hyperlink?: string };
  if (o.richText) return o.richText.map((t) => t.text ?? '').join('');
  if (o.result !== undefined) return cellText(o.result);
  if (o.text !== undefined) return cellText(o.text);
  return String(v);
}

/** อ่านไฟล์ที่ผู้ใช้เลือก (.json / .csv / .xlsx) เป็นรายการ object */
export async function readRowsFromFile(file: File): Promise<SheetRow[]> {
  if (/\.json$/i.test(file.name)) {
    const parsed = JSON.parse(await file.text());
    return Array.isArray(parsed) ? parsed : Array.isArray(parsed?.data) ? parsed.data : [];
  }
  if (/\.csv$/i.test(file.name) || /\.txt$/i.test(file.name)) {
    return rowsToObjects(parseCsv(await file.text()));
  }
  return readWorkbook(await file.arrayBuffer());
}
