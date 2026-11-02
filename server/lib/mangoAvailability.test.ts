import { describe, expect, it } from "vitest";
import { matchProjectCode, resolveAvailability } from "./mangoAvailability";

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
    // ใบจอง (B) แมปเป็น Reserved ตั้งแต่ 2 พ.ย. 2026 — แยก "จองไว้" ออกจาก "ขายแล้ว"
    // แต่ยังไม่ผ่านเหมือนเดิม: ว่างเท่านั้นที่ออกใบเสนอราคาได้
    const r = resolveAvailability(index, "A102", "A");
    expect(r.available).toBe(false);
    expect(r.status).toBe("Reserved");
    expect(r.reason).toContain("Reserved");
  });
  it("Holding ก็ไม่ผ่าน และขึ้นว่าจองไว้", () => {
    const r = resolveAvailability(index, "888");
    expect(r.available).toBe(false);
    expect(r.status).toBe("Reserved");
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


describe("matchProjectCode", () => {
  // ชื่อจริงที่ listProjects ของ Mango ส่งกลับมา (บัญชี MG1)
  const mango = [
    { code: "2017001", name: "Olympus City Garden" },
    { code: "2025007", name: "Lumina Luxury Pool Villa" },
    { code: "2026001", name: "Love It Wongamat Beach Pattaya" },
  ];
  it("จับคู่ชื่อที่ Booking ใช้จริงได้ทั้งสามโครงการ", () => {
    expect(matchProjectCode("Project LOVEIT", mango)).toBe("2026001");
    expect(matchProjectCode("Project LUMINA", mango)).toBe("2025007");
    expect(matchProjectCode("OLYMPUS", mango)).toBe("2017001");
  });
  it("จับคู่ด้วยชื่อฝั่ง Mango ตรงๆ ก็ได้", () => {
    expect(matchProjectCode("Olympus City Garden", mango)).toBe("2017001");
  });
  it("ไม่สนตัวพิมพ์และช่องว่าง", () => {
    expect(matchProjectCode("  project   loveit  ", mango)).toBe("2026001");
  });
  it("โครงการที่ไม่มีใน Mango คืน null ไม่จับคู่มั่ว", () => {
    expect(matchProjectCode("MARINA GOLDEN BAY VICTORIA", mango)).toBeNull();
    expect(matchProjectCode("HARMONIA CITY GARDEN PATTAYA", mango)).toBeNull();
  });
  it("ชื่อสั้นเกินไปไม่จับคู่", () => {
    expect(matchProjectCode("LO", mango)).toBeNull();
    expect(matchProjectCode("", mango)).toBeNull();
  });
});
