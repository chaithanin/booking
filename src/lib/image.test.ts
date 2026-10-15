import { describe, expect, it } from "vitest";
import { ASSET_MIMES, MAX_ASSET_BYTES } from "../../server/lib/storage";
import { LOGO_ACCEPT, LOGO_MIMES, MAX_UPLOAD_BYTES, PLAN_ACCEPT, PLAN_MIMES, formatBytes } from "./image";

/**
 * หน้าเว็บกับเซิร์ฟเวอร์ต้องรับชนิดไฟล์ชุดเดียวกัน
 *
 * บั๊กจริงที่เทสนี้ไล่มาจาก: หน้าเว็บเปิดให้เลือก `image/svg+xml` ทุกช่องอัปโหลด
 * แต่ `ASSET_MIMES` ของเซิร์ฟเวอร์ไม่รับ SVG โดยตั้งใจ (bucket เปิดอ่านสาธารณะ + SVG รันสคริปต์ได้)
 * อัปโหลดแปลนเป็น SVG จึงถูกตีกลับ 400 ทุกครั้ง และข้อความ error ยังบอกว่า SVG ใช้ได้
 * ผลคือผู้ดูแลระบบอัปแล้วรูปไม่ขึ้น โดยไม่มีอะไรบอกว่าทำไม
 */
describe("ชนิดไฟล์ที่อัปโหลดได้", () => {
  it("ทุกชนิดที่หน้าเว็บเปิดให้เลือก เซิร์ฟเวอร์ต้องรับจริง", () => {
    for (const mime of PLAN_MIMES) {
      expect(ASSET_MIMES, `หน้าเว็บเปิดให้เลือก "${mime}" แต่เซิร์ฟเวอร์ไม่รับ — อัปแล้วจะถูกตีกลับ 400`).toContain(mime);
    }
    for (const mime of LOGO_MIMES) {
      expect(ASSET_MIMES, `หน้าเว็บเปิดให้เลือก "${mime}" แต่เซิร์ฟเวอร์ไม่รับ — อัปแล้วจะถูกตีกลับ 400`).toContain(mime);
    }
  });

  it("ไม่เปิดให้เลือก SVG — เซิร์ฟเวอร์ปฏิเสธโดยตั้งใจเพราะ SVG รันสคริปต์ได้", () => {
    expect(PLAN_MIMES).not.toContain("image/svg+xml");
    expect(LOGO_MIMES).not.toContain("image/svg+xml");
    expect(ASSET_MIMES.has("image/svg+xml")).toBe(false);
  });

  it("แปลนรับ PDF ได้ (เรนเดอร์หน้าแรกเป็น PNG) ส่วนโลโก้/รูปไม่รับ", () => {
    expect(PLAN_MIMES).toContain("application/pdf");
    expect(LOGO_MIMES).not.toContain("application/pdf");
  });

  it("ค่า accept พร้อมใส่ใน input type=file ได้ตรงๆ", () => {
    expect(PLAN_ACCEPT.split(",")).toEqual(PLAN_MIMES);
    expect(LOGO_ACCEPT.split(",")).toEqual(LOGO_MIMES);
    expect(PLAN_ACCEPT).not.toContain("svg");
  });
});

describe("ขนาดไฟล์ที่อัปโหลดได้", () => {
  it("ลิมิตฝั่งหน้าเว็บต้องเท่ากับของเซิร์ฟเวอร์ ไม่งั้นจะปล่อยไฟล์ที่เซิร์ฟเวอร์ตีกลับขึ้นไป", () => {
    expect(MAX_UPLOAD_BYTES).toBe(MAX_ASSET_BYTES);
  });

  it("ลิมิตต้องน้อยกว่าลิมิต body ของ /api/admin (25 MB) หลังคิด base64 ที่โตขึ้น ~1.37 เท่า", () => {
    // ถ้าไม่เผื่อตรงนี้ ไฟล์ที่ \"ผ่าน\" ลิมิตจะไปเด้ง 413 request entity too large แทน
    expect(Math.ceil((MAX_UPLOAD_BYTES * 4) / 3)).toBeLessThan(25 * 1024 * 1024);
  });

  it("บอกขนาดไฟล์ให้คนอ่านรู้เรื่อง", () => {
    expect(formatBytes(15 * 1024 * 1024)).toBe("15.0 MB");
    expect(formatBytes(512 * 1024)).toBe("512 KB");
  });
});
