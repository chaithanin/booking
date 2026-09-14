import { describe, expect, it } from "vitest";
import { resolveAvailability } from "./mangoAvailability";

const index = {
  byBuildingCode: new Map([
    ["A::101", "0"],   // ว่าง
    ["A::102", "B"],   // ใบจอง
    ["D::101", "D"],   // ดาวน์ (เลขห้องซ้ำกับ A101 คนละอาคาร)
    ["A::103", "X"],   // รหัสที่ระบบยังไม่รู้จัก
  ]),
  byCode: new Map([["777", "0"], ["888", "H"]]),
};

describe("resolveAvailability", () => {
  it("ห้องว่างผ่าน", () => {
    const r = resolveAvailability(index, "A101", "A");
    expect(r.checked).toBe(true);
    expect(r.available).toBe(true);
    expect(r.status).toBe("Available");
  });
  it("ห้องที่มีใบจองแล้วไม่ผ่าน และบอกสถานะจริง", () => {
    const r = resolveAvailability(index, "A102", "A");
    expect(r.available).toBe(false);
    expect(r.status).toBe("Reserved");
    expect(r.reason).toContain("Reserved");
  });
  it("แยกห้องเลขเดียวกันคนละอาคารได้", () => {
    expect(resolveAvailability(index, "101", "A").available).toBe(true);
    expect(resolveAvailability(index, "101", "D").available).toBe(false);
  });
  it("ตัดตัวอักษรนำหน้ารหัสห้องออกก่อนจับคู่", () => {
    expect(resolveAvailability(index, "APOLLO101", "A").available).toBe(true);
  });
  it("ไม่ระบุอาคารก็ใช้รหัสห้องที่ไม่ซ้ำได้", () => {
    expect(resolveAvailability(index, "L777").available).toBe(true);
    expect(resolveAvailability(index, "888").available).toBe(false);
  });
  it("สถานะที่ไม่รู้จักไม่ตัดสินว่าว่างหรือไม่ว่าง", () => {
    const r = resolveAvailability(index, "A103", "A");
    expect(r.checked).toBe(true);
    expect(r.available).toBeNull();
    expect(r.mangoStatus).toBe("X");
  });
  it("ห้องที่ไม่มีใน Mango ถือว่าตรวจไม่ได้ ไม่ใช่ไม่ว่าง", () => {
    const r = resolveAvailability(index, "Z999", "Z");
    expect(r.checked).toBe(false);
    expect(r.available).toBeNull();
  });
});
