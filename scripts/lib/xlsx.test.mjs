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
