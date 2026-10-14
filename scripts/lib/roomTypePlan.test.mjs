import { describe, expect, it } from "vitest";
import { bedroomsFromName, isNonSellableType, mode, planRoomTypes, toRoomTypeBody } from "./roomTypePlan.mjs";

describe("bedroomsFromName", () => {
  it("ถอดจำนวนห้องนอนจากชื่อที่สะกดต่างกันได้", () => {
    expect(bedroomsFromName("Studio")).toBe(0);
    expect(bedroomsFromName("สตูดิโอ")).toBe(0);
    expect(bedroomsFromName("1 Bedroom")).toBe(1);
    expect(bedroomsFromName("1 Bedroom Corner")).toBe(1);
    expect(bedroomsFromName("1 ห้องนอน")).toBe(1);
    expect(bedroomsFromName("2 Bedroom")).toBe(2);
    expect(bedroomsFromName("2 ห้องนอน combine")).toBe(2);
    expect(bedroomsFromName("Two Bedrooms")).toBe(2);
    expect(bedroomsFromName("3BR")).toBe(3);
  });

  it("Studio ชนะแม้ชื่อมีเลข เพราะสตูดิโอไม่มีห้องนอนแยก", () => {
    expect(bedroomsFromName("Studio 1")).toBe(0);
  });

  it("ถอดไม่ได้คืน null ไม่เดาเป็น 0", () => {
    // 0 กับ "ไม่รู้" ต้องแยกกัน ไม่งั้นสตูดิโอกับแบบที่ยังไม่รู้จะกลายเป็นค่าเดียวกัน
    expect(bedroomsFromName("Penthouse")).toBeNull();
    expect(bedroomsFromName("Duplex")).toBeNull();
    expect(bedroomsFromName("")).toBeNull();
    expect(bedroomsFromName(null)).toBeNull();
  });
});

describe("isNonSellableType", () => {
  it("ล็อบบี้ไม่ใช่แบบห้องขาย (รวมที่สะกดผิดเป็น Robby)", () => {
    expect(isNonSellableType("Lobby")).toBe(true);
    expect(isNonSellableType(" robby ")).toBe(true);
    expect(isNonSellableType("Studio")).toBe(false);
  });
});

describe("mode", () => {
  it("คืนค่าที่พบบ่อยสุด ไม่ใช่ค่าเฉลี่ย", () => {
    // ค่าเฉลี่ยของชุดนี้คือ 30.5 ซึ่งไม่มีห้องไหนเป็นจริง — จึงต้องได้ 26
    expect(mode([26, 26, 26, 50])).toBe(26);
  });
  it("ข้ามศูนย์และค่าว่าง", () => {
    expect(mode([0, 0, 40, 40, "", null])).toBe(40);
    expect(mode([0, 0])).toBeNull();
    expect(mode([])).toBeNull();
  });
  it("เสมอกันเลือกค่าน้อยกว่า เพื่อให้ผลเหมือนกันทุกครั้งที่รัน", () => {
    expect(mode([50, 26])).toBe(26);
    expect(mode([26, 50])).toBe(26);
  });
});

describe("planRoomTypes", () => {
  const rooms = [
    { Room: "A101", Type: "Studio", SizeValue: 26, PriceTC: 2651220 },
    { Room: "A102", Type: "Studio", SizeValue: 26, PriceTC: 2651220 },
    { Room: "A103", Type: "Studio", SizeValue: 28, PriceTC: 2800000 },
    { Room: "A110", Type: "1 Bedroom", SizeValue: 40, PriceTC: 4152960 },
    { Room: "A111", Type: "1 Bedroom", SizeValue: 40, PriceTC: 0 },
    { Room: "A115", Type: "2 Bedroom", SizeValue: 50, PriceTC: 5191200 },
    { Room: "A104", Type: "Lobby", SizeValue: 0, PriceTC: 0 },
    { Room: "A105", Type: "", SizeValue: 0, PriceTC: 0 },
  ];

  it("จัดกลุ่มตามประเภท เรียงตามจำนวนห้องมากไปน้อย", () => {
    const { types } = planRoomTypes(rooms);
    expect(types.map((t) => t.name)).toEqual(["Studio", "1 Bedroom", "2 Bedroom"]);
    expect(types[0].rooms).toBe(3);
  });

  it("ข้ามล็อบบี้และห้องที่ยังไม่ตั้งประเภท แล้วรายงานจำนวน", () => {
    const { types, skipped } = planRoomTypes(rooms);
    expect(types.some((t) => t.name === "Lobby")).toBe(false);
    expect(skipped).toEqual({ nonSellable: 1, noType: 1 });
  });

  it("sqm และราคาใช้ค่าที่พบบ่อยสุด พร้อมบอกช่วงให้ตรวจเองได้", () => {
    const studio = planRoomTypes(rooms).types.find((t) => t.name === "Studio");
    expect(studio.sqm).toBe(26);
    expect(studio.sqmRange).toEqual({ min: 26, max: 28, n: 3 });
    expect(studio.standardPrice).toBe(2651220);
  });

  it("นับห้องที่ยังไม่มีขนาด/ราคา เพื่อให้เห็นว่าข้อมูลขาดตรงไหน", () => {
    const one = planRoomTypes(rooms).types.find((t) => t.name === "1 Bedroom");
    expect(one.missingPrice).toBe(1);
    expect(one.missingSize).toBe(0);
  });

  it("ห้องน้ำเป็น null ทุกแบบ เพราะฐานข้อมูลไม่มีข้อมูลนี้", () => {
    for (const t of planRoomTypes(rooms).types) expect(t.bathrooms).toBeNull();
  });

  it("รับค่าที่ไม่ใช่รายการได้ ไม่พัง", () => {
    expect(planRoomTypes(null).types).toEqual([]);
    expect(planRoomTypes(undefined).skipped).toEqual({ nonSellable: 0, noType: 0 });
  });
});

describe("toRoomTypeBody", () => {
  it("ค่าที่ยังไม่รู้ส่งเป็น 0 ตาม default ของ API", () => {
    const t = { name: "Penthouse", sqm: null, standardPrice: null, bedrooms: null, bathrooms: null };
    expect(toRoomTypeBody(t, 3)).toEqual({
      name: "Penthouse", sqm: 0, bedrooms: 0, bathrooms: 0, standardPrice: 0, description: "", sortOrder: 3,
    });
  });
  it("ส่งค่าที่รู้แล้วตามจริง", () => {
    const t = { name: "Studio", sqm: 26, standardPrice: 2651220, bedrooms: 0, bathrooms: null };
    expect(toRoomTypeBody(t, 0)).toMatchObject({ name: "Studio", sqm: 26, standardPrice: 2651220, bedrooms: 0, sortOrder: 0 });
  });
});
