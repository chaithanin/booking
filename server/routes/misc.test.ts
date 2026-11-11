import { describe, expect, it } from "vitest";
import { queueKeyMatches } from "./misc";

describe("queueKeyMatches (รหัสจอคิว)", () => {
  it("รหัสเซิร์ฟเวอร์ว่าง = ปฏิเสธทุกค่า แม้ส่งค่าว่างมา (fail closed)", () => {
    // เดิมค่าสำรอง "qq" ฝังในโค้ด ถ้า --set-secrets ตกหล่นใครก็สร้าง/ลบคิวได้
    // ตอนนี้ production ที่ไม่ได้ตั้งรหัสจะได้ค่าว่าง แล้วต้องปฏิเสธทั้งหมด
    expect(queueKeyMatches("", "")).toBe(false);
    expect(queueKeyMatches("qq", "")).toBe(false);
    expect(queueKeyMatches("anything", "")).toBe(false);
  });

  it("รหัสตรงเท่านั้นที่ผ่าน", () => {
    expect(queueKeyMatches("s3cret", "s3cret")).toBe(true);
    expect(queueKeyMatches("wrong", "s3cret")).toBe(false);
    expect(queueKeyMatches("", "s3cret")).toBe(false);
  });

  it("เทียบความยาวต่างกันได้โดยไม่ throw (timing-safe)", () => {
    expect(queueKeyMatches("short", "a-much-longer-secret")).toBe(false);
  });
});
