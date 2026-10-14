import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mode, planLoveitTypes, toRoomTypeBody, typeDescription, typeName } from "./loveitTypes.mjs";

const data = JSON.parse(readFileSync(new URL("../data/loveit-room-types.json", import.meta.url), "utf8"));

describe("รายการแบบห้องของ LOVEIT", () => {
  it("จำนวนแบบต่อตึกตรงกับที่ผู้ดูแลระบบให้มา", () => {
    const per = new Map();
    for (const t of data.types) per.set(t.building, (per.get(t.building) ?? 0) + 1);
    expect([...per.entries()].sort()).toEqual([["A", 10], ["B", 11], ["C", 12], ["D", 9]]);
    expect(data.types).toHaveLength(42);
  });

  it("ขนาดที่พบในแต่ละตึกตรงกับรายการ", () => {
    const sizes = (b) => [...new Set(data.types.filter((t) => t.building === b).map((t) => t.sqm))].sort((x, y) => x - y);
    expect(sizes("A")).toEqual([26, 30, 37, 40, 50, 51, 54]);
    expect(sizes("B")).toEqual([26, 28, 32, 33, 34, 37, 41, 48, 50, 61]);
    expect(sizes("C")).toEqual([26, 37, 38, 45, 50, 51, 67]);
    expect(sizes("D")).toEqual([26, 32, 37, 45, 50, 60, 76]);
  });

  it("เลข TYPE เรียงต่อเนื่องในแต่ละตึก ไม่ขาดไม่เกิน", () => {
    for (const b of ["A", "B", "C", "D"]) {
      const nums = data.types.filter((t) => t.building === b).map((t) => Number(t.type.replace(/\D/g, "")));
      expect(nums).toEqual(nums.map((_, i) => i + 1));
    }
  });

  it("ชื่อแบบห้องห้ามซ้ำกัน — ฐานข้อมูลมี unique (projectId, name)", () => {
    const names = data.types.map(typeName);
    expect(new Set(names).size).toBe(names.length);
  });

  it("จำนวนห้องนอนมีแค่ 0 / 1 / 2 ตามที่มีจริงในโครงการ", () => {
    expect([...new Set(data.types.map((t) => t.bedrooms))].sort()).toEqual([0, 1, 2]);
  });
});

describe("planLoveitTypes", () => {
  const room = (over = {}) => ({ Building: "A", SizeValue: 26, PriceTC: 2_000_000, ...over });
  const rows = [
    { building: "A", type: "TYPE 001", sqm: 26, bedrooms: 0 },
    { building: "A", type: "TYPE 002", sqm: 26, bedrooms: 0 },
    { building: "B", type: "TYPE 001", sqm: 50, bedrooms: 2 },
  ];

  it("ตั้งชื่อด้วยตึก + TYPE เพราะชื่อห้ามซ้ำในโครงการเดียว", () => {
    expect(typeName({ building: "A", type: "TYPE 001" })).toBe("A · TYPE 001");
    expect(typeDescription({ building: "C", type: "TYPE 004", sqm: 38, bedrooms: 1 })).toBe("ตึก C · 1 Bedroom · 38 ตร.ม.");
    expect(typeDescription({ building: "A", type: "TYPE 001", sqm: 26, bedrooms: 0 })).toBe("ตึก A · Studio · 26 ตร.ม.");
  });

  it("หาราคามาตรฐานจากห้องจริงของตึก+ขนาดนั้น", () => {
    const [a1] = planLoveitTypes(rows, [room({ PriceTC: 2_400_000 }), room({ PriceTC: 2_400_000 }), room({ PriceTC: 9_000_000 })]);
    expect(a1.standardPrice).toBe(2_400_000); // ค่าที่พบบ่อยสุด ไม่ใช่ค่าเฉลี่ย
    expect(a1.matchedRooms).toBe(3);
  });

  it("ขนาดที่มีเศษถือว่าตรงเมื่อปัดเป็นจำนวนเต็มแล้วเท่ากัน", () => {
    const [a1] = planLoveitTypes(rows, [room({ SizeValue: 25.72 }), room({ SizeValue: 26.4 })]);
    expect(a1.matchedRooms).toBe(2);
  });

  it("บอกว่ามีกี่แบบที่ใช้ขนาดเดียวกันในตึกนั้น — ราคาจึงเป็นของทั้งกลุ่ม ไม่ใช่ของแบบเดียว", () => {
    const [a1, a2, b1] = planLoveitTypes(rows, [room()]);
    expect(a1.sharedWith).toBe(1);
    expect(a2.sharedWith).toBe(1);
    expect(b1.sharedWith).toBe(0);
  });

  it("ตึกคนละตึกไม่ปนกัน", () => {
    const [, , b1] = planLoveitTypes(rows, [room({ Building: "A", SizeValue: 50, PriceTC: 1 })]);
    expect(b1.matchedRooms).toBe(0);
    expect(b1.standardPrice).toBeNull();
  });

  it("ไม่มีห้องจริงเลยก็ยังสร้างแบบได้ แค่ไม่มีราคา", () => {
    const [a1] = planLoveitTypes(rows, []);
    expect(a1.matchedRooms).toBe(0);
    expect(a1.standardPrice).toBeNull();
    expect(toRoomTypeBody(a1, 0)).toMatchObject({ name: "A · TYPE 001", sqm: 26, bedrooms: 0, bathrooms: 0, standardPrice: 0 });
  });

  it("จำนวนห้องน้ำเป็น 0 เสมอ — ฐานข้อมูลไม่มีข้อมูลนี้ ไม่เดาจากจำนวนห้องนอน", () => {
    for (const t of planLoveitTypes(data.types, [])) expect(t.bathrooms).toBe(0);
  });

  it("mode: ไม่มีค่าที่ใช้ได้คืน null และเสมอกันเลือกค่าน้อยกว่า", () => {
    expect(mode([])).toBeNull();
    expect(mode([0, -1])).toBeNull();
    expect(mode([30, 40])).toBe(30);
  });
});

describe("จับคู่ราคาแบบยอมขนาดคลาด (ตึก C/D ในระบบเพี้ยน 1–2 ตร.ม.)", () => {
  const rows = [{ building: "C", type: "TYPE 007", sqm: 50, bedrooms: 2 }];
  const rooms = [
    { Building: "C", SizeValue: 51, PriceTC: 5_000_000 },
    { Building: "C", SizeValue: 51, PriceTC: 5_000_000 },
    { Building: "C", SizeValue: 49, PriceTC: 4_000_000 },
  ];

  it("ไม่ยอมคลาดเลยถ้าไม่ได้สั่ง — ของเดิมไม่เปลี่ยนพฤติกรรม", () => {
    const [t] = planLoveitTypes(rows, rooms);
    expect(t.matchedSize).toBeNull();
    expect(t.standardPrice).toBeNull();
    expect(t.matchedRooms).toBe(0);
  });

  it("ยอมคลาดแล้วใช้ขนาดที่ใกล้ที่สุดในตึกนั้น", () => {
    const [t] = planLoveitTypes(rows, rooms, { tolerance: 2 });
    expect(t.matchedSize).toBe(49); // 49 กับ 51 ห่างเท่ากัน เสมอกันเลือกค่าน้อยกว่าเพื่อให้ผลคงที่
    expect(t.standardPrice).toBe(4_000_000);
    expect(t.sqm).toBe(50); // ขนาดที่บันทึกยังเป็นของรายการจริงเสมอ
  });

  it("ขนาดตรงเป๊ะชนะขนาดใกล้เคียงเสมอ", () => {
    const [t] = planLoveitTypes(rows, [...rooms, { Building: "C", SizeValue: 50, PriceTC: 7_000_000 }], { tolerance: 2 });
    expect(t.matchedSize).toBe(50);
    expect(t.standardPrice).toBe(7_000_000);
  });

  it("เกินพิสัยที่ยอมได้ก็ยังไม่จับคู่ — D TYPE 009 (76) ที่ใกล้สุดคือ 62", () => {
    const [t] = planLoveitTypes([{ building: "D", type: "TYPE 009", sqm: 76, bedrooms: 2 }], [{ Building: "D", SizeValue: 62, PriceTC: 1 }], { tolerance: 2 });
    expect(t.matchedSize).toBeNull();
    expect(t.standardPrice).toBeNull();
  });

  it("ไม่ข้ามไปหยิบห้องของตึกอื่นมาแม้ขนาดจะตรง", () => {
    const [t] = planLoveitTypes(rows, [{ Building: "A", SizeValue: 50, PriceTC: 9 }], { tolerance: 2 });
    expect(t.matchedSize).toBeNull();
  });
});
