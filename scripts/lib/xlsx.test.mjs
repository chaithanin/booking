import { describe, expect, it } from "vitest";
import { readFileSync, unlinkSync } from "node:fs";
import { columnName, crc32, escapeXml, sheetXml, writeXlsx, zip } from "./xlsx.mjs";

describe("columnName", () => {
  it("นับเป็นชื่อคอลัมน์ของ Excel", () => {
    expect([1, 2, 26, 27, 28, 52, 53].map(columnName)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
  });
});

describe("escapeXml", () => {
  it("หนีอักขระที่ XML ห้ามมีดิบๆ — ชื่อโครงการมี & ได้", () => {
    expect(escapeXml("A & B <c>")).toBe("A &amp; B &lt;c&gt;");
  });

  it("ตัดอักขระควบคุมที่ทำให้ Excel ฟ้องไฟล์เสีย แต่เก็บขึ้นบรรทัดใหม่ไว้", () => {
    expect(escapeXml("ก\u0000ข\u0007ค\nง")).toBe("กขค\nง");
  });

  it("ภาษาไทยไม่ถูกแตะ", () => {
    expect(escapeXml("ห้อง A115")).toBe("ห้อง A115");
  });
});

describe("sheetXml", () => {
  it("ตัวเลขเขียนเป็นตัวเลข ไม่ใช่ข้อความ — ไม่งั้น Excel บวกลบไม่ได้", () => {
    const xml = sheetXml([[52]]);
    expect(xml).toContain("<c r=\"A1\"><v>52</v></c>");
    expect(xml).not.toContain("inlineStr");
  });

  it("ข้อความเขียนเป็น inline string", () => {
    expect(sheetXml([["A115"]])).toContain("inlineStr");
  });

  it("ช่องว่างกับ null เป็นเซลล์เปล่า ไม่ใช่เลข 0 — 0 แปลว่าขนาดศูนย์ซึ่งคนละเรื่องกับไม่รู้", () => {
    const xml = sheetXml([[null, "", 0]]);
    expect(xml).toContain("<c r=\"A1\"/>");
    expect(xml).toContain("<c r=\"B1\"/>");
    expect(xml).toContain("<c r=\"C1\"><v>0</v></c>");
  });

  it("เลขแถวเริ่มที่ 1 ตามที่ Excel นับ", () => {
    expect(sheetXml([["a"], ["b"]])).toContain("<row r=\"2\">");
  });
});

describe("zip", () => {
  it("ขึ้นต้นด้วยลายเซ็น PK และจบด้วยท้ายไดเรกทอรี", () => {
    const buf = zip([{ name: "a.txt", data: "hello" }]);
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(buf.readUInt32LE(buf.length - 22)).toBe(0x06054b50);
  });

  it("CRC32 ตรงกับค่ามาตรฐาน", () => {
    expect(crc32(Buffer.from("hello"))).toBe(0x3610a686);
  });
});

describe("writeXlsx", () => {
  const path = "/tmp/xlsx-test.xlsx";

  it("เขียนไฟล์ที่มีชิ้นส่วนครบตามที่ Excel ต้องการ", () => {
    const out = writeXlsx(path, [{ name: "ทดสอบ", rows: [["Room", "Size"], ["A115", 50]] }]);
    expect(out).toEqual({ sheets: 1, rows: 2 });
    const buf = readFileSync(path);
    for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]) {
      expect(buf.includes(Buffer.from(part)), part).toBe(true);
    }
    unlinkSync(path);
  });

  it("ชื่อแผ่นงานที่ยาวเกินหรือมีอักขระต้องห้ามถูกตัดให้ Excel รับได้", () => {
    writeXlsx(path, [{ name: "a/b:c*d?e[f]".padEnd(60, "x"), rows: [["x"]] }]);
    const xml = readFileSync(path).toString("latin1");
    const name = /<sheet name="([^"]+)"/.exec(xml)?.[1] ?? "";
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[\\/:?*[\]]/);
    unlinkSync(path);
  });

  it("ไม่มีแผ่นงานเลยต้องฟ้อง ไม่ใช่เขียนไฟล์เปล่าที่เปิดไม่ขึ้น", () => {
    expect(() => writeXlsx(path, [])).toThrow(/แผ่นงาน/);
  });
});

describe("readXlsxRows", async () => {
  const { readXlsxRows, unzip } = await import("./xlsx.mjs");
  const { deflateRawSync } = await import("node:zlib");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");

  /** ZIP แบบบีบอัด (method 8) อย่างที่ Excel เขียนจริง — ตัวเขียนของเราเก็บดิบอย่างเดียว จึงต้องประกอบเองในเทส */
  const deflatedZip = (entries) => {
    const chunks = []; const central = []; let offset = 0;
    for (const e of entries) {
      const name = Buffer.from(e.name, "utf8"); const data = Buffer.from(e.data, "utf8"); const packed = deflateRawSync(data);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(crc32(data), 14);
      local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
      chunks.push(local, name, packed);
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(crc32(data), 16);
      cd.writeUInt32LE(packed.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(offset, 42);
      central.push(Buffer.concat([cd, name]));
      offset += 30 + name.length + packed.length;
    }
    const dir = Buffer.concat(central); const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...chunks, dir, end]);
  };

  it("อ่านไฟล์ที่ตัวเขียนของเราสร้างกลับมาได้เหมือนเดิม (inline string, ช่องว่าง, ตัวเลข, อักขระพิเศษ)", () => {
    const path = join(tmpdir(), `xlsx-read-${process.pid}.xlsx`);
    writeXlsx(path, [{ name: "ราคา", rows: [["ห้อง", "ราคา", "หมายเหตุ"], ["A101", 2651220, ""], ["B & C <1>", 0.5, "เลิฟ อิท"]] }]);
    try {
      expect(readXlsxRows(path)).toEqual([["ห้อง", "ราคา", "หมายเหตุ"], ["A101", "2651220", ""], ["B & C <1>", "0.5", "เลิฟ อิท"]]);
    } finally { unlinkSync(path); }
  });

  it("อ่านไฟล์แบบที่ Excel เขียน: บีบอัด + sharedStrings + ช่องที่ข้ามคอลัมน์และข้ามแถว", () => {
    const shared = `<sst><si><t>pre_event</t></si><si><r><t>asking</t></r><r><t xml:space="preserve">_price2</t></r></si><si><t>A &amp; B</t><rPh><t>คำอ่าน</t></rPh></si></sst>`;
    const sheet = `<worksheet><sheetData>` +
      `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>` +
      `<row r="3"><c r="A3" s="5" t="s"><v>2</v></c><c r="B3" s="2"/><c r="C3"><v>2651220</v></c><c r="AA3" t="str"><v>x</v></c></row>` +
      `</sheetData></worksheet>`;
    const rows = readXlsxRows(deflatedZip([{ name: "xl/sharedStrings.xml", data: shared }, { name: "xl/worksheets/sheet1.xml", data: sheet }]));
    expect(rows[0]).toEqual(["pre_event", "", "asking_price2"]);
    expect(rows[1]).toEqual([]);
    expect(rows[2].slice(0, 3)).toEqual(["A & B", "", "2651220"]);
    expect(rows[2][26]).toBe("x");
  });

  it("ไม่ใช่ไฟล์ ZIP → บอกตรงๆ", () => {
    expect(() => unzip(Buffer.from("ไม่ใช่ไฟล์ excel แน่นอน เป็นข้อความธรรมดา"))).toThrow(/ZIP/);
  });
});
