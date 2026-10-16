import { describe, expect, it } from "vitest";
import { actualValue, buildingOfType, comparableName, planFieldUpdate } from "./roomTypeFields.mjs";

const types = [
  { id: "1", name: "A · TYPE 001", sqm: 26, bedrooms: 0, bathrooms: 0 },
  { id: "2", name: "A · TYPE 009", sqm: 51, bedrooms: 2, bathrooms: 1 },
  { id: "3", name: "C · TYPE 012", sqm: 67, bedrooms: 2, bathrooms: 0 },
];

describe("buildingOfType", () => {
  it("อ่านตึกจากชื่อแบบห้อง", () => {
    expect(buildingOfType("A · TYPE 001")).toBe("A");
    expect(buildingOfType("c · type 012")).toBe("C");
  });

  it("ชื่อที่ไม่เข้ารูปคืนค่าว่าง ไม่ใช่เดา", () => {
    for (const n of ["Studio", "", "· TYPE 001"]) expect(buildingOfType(n), n).toBe("");
  });
});

describe("comparableName", () => {
  it("ช่องว่างซ้ำและตัวพิมพ์ไม่ทำให้จับคู่พลาด", () => {
    expect(comparableName("a  ·   type 001")).toBe(comparableName("A · TYPE 001"));
  });
});

describe("planFieldUpdate", () => {
  it("ใส่ค่าเดียวให้ทุกแบบ และข้ามแบบที่ค่าตรงอยู่แล้ว", () => {
    const got = planFieldUpdate(types, "bathrooms", { value: 1 });
    expect(got.change.map((c) => c.type.id)).toEqual(["1", "3"]);
    expect(got.same.map((t) => t.id)).toEqual(["2"]);
    expect(got.change[0]).toMatchObject({ from: 0, to: 1, byOverride: false });
  });

  it("ระบุรายแบบได้ และชนะค่ารวม", () => {
    const got = planFieldUpdate(types, "bathrooms", { value: 1, overrides: { "C · TYPE 012": 2 } });
    const c12 = got.change.find((c) => c.type.id === "3");
    expect(c12).toMatchObject({ to: 2, byOverride: true });
  });

  it("ชื่อใน overrides ที่ไม่มีอยู่จริงต้องฟ้อง ไม่ใช่เงียบ — พิมพ์ชื่อผิดแล้วนึกว่าแก้แล้ว", () => {
    const got = planFieldUpdate(types, "bathrooms", { value: 1, overrides: { "C · TYPE 099": 2 } });
    expect(got.unknownOverrides).toEqual(["C · TYPE 099"]);
  });

  it("ทำเฉพาะตึกที่ระบุ", () => {
    const got = planFieldUpdate(types, "bathrooms", { value: 1, onlyBuilding: ["C"] });
    expect(got.change.map((c) => c.type.id)).toEqual(["3"]);
    expect(got.skipped).toHaveLength(2);
  });

  it("ไม่ระบุค่าเลย = ไม่แก้อะไร ไม่ใช่ตั้งเป็นศูนย์", () => {
    const got = planFieldUpdate(types, "bathrooms", {});
    expect(got.change).toHaveLength(0);
    expect(got.skipped).toHaveLength(3);
  });

  it("ค่าติดลบไม่ถูกส่งไปเขียน", () => {
    const got = planFieldUpdate(types, "bathrooms", { value: -1 });
    expect(got.change).toHaveLength(0);
    expect(got.skipped[0].reason).toMatch(/ติดลบ/);
  });

  it("ช่องที่ไม่รู้จักต้องโยนทิ้ง ไม่ใช่เขียนช่องมั่ว", () => {
    expect(() => planFieldUpdate(types, "imageUrl", { value: 1 })).toThrow(/bathrooms/);
  });

  it("แก้ห้องนอนก็ใช้ตัวเดียวกันได้", () => {
    const got = planFieldUpdate(types, "bedrooms", { value: 0, onlyBuilding: ["A"] });
    expect(got.change.map((c) => c.type.id)).toEqual(["2"]);
    expect(got.change[0]).toMatchObject({ from: 2, to: 0 });
  });

  it("แบบห้องไม่มีชื่อถูกข้าม ไม่ทำให้ทั้งชุดพัง", () => {
    const got = planFieldUpdate([...types, { id: "4", name: "  " }], "bathrooms", { value: 1 });
    expect(got.change).toHaveLength(2);
  });
});

describe("ดึงราคาจากห้องจริง (ข้อมูลชุดเดียวกับหน้า Matrix)", () => {
  const priced = [
    { id: "p1", name: "D · TYPE 005", sqm: 45, units: 8, standardPrice: 0, actual: { price: 4200000, priceTC: 4200000, priceFQ: 4200000, priceTQ: 4200000 } },
    { id: "p2", name: "D · TYPE 009", sqm: 76, units: 8, standardPrice: 0, actual: { price: 7100000, priceTC: 7100000, priceFQ: 8200000, priceTQ: 7100000 } },
    { id: "p3", name: "D · TYPE 001", sqm: 26, units: 8, standardPrice: 2500000, actual: { price: 2500000, priceTC: 2500000, priceFQ: 2500000, priceTQ: 2500000 } },
    { id: "p4", name: "D · TYPE 099", sqm: 30, units: 0, standardPrice: 0, actual: { price: null, priceTC: null, priceFQ: null, priceTQ: null } },
  ];

  it("actualValue อ่านราคาที่ห้องจริงใช้", () => {
    expect(actualValue(priced[1], "priceFQ")).toBe(8200000);
  });

  it("ช่องราคาที่ไม่รู้จักต้องโยนทิ้ง", () => {
    expect(() => actualValue(priced[0], "priceXX")).toThrow(/price/);
  });

  it("ตั้งราคาแม่แบบจากห้องจริง เฉพาะแบบที่ยังไม่ตรง", () => {
    const got = planFieldUpdate(priced, "standardPrice", { fromActual: "price" });
    expect(got.change.map((c) => [c.type.id, c.to])).toEqual([["p1", 4200000], ["p2", 7100000]]);
    expect(got.same.map((t) => t.id)).toEqual(["p3"]);
    expect(got.change[0].fromRooms).toBe(true);
  });

  it("แบบที่ไม่มีห้อง จึงไม่มีราคาให้ดึง ต้องข้ามพร้อมบอกเหตุผล ไม่ใช่ตั้งเป็นศูนย์", () => {
    const got = planFieldUpdate(priced, "standardPrice", { fromActual: "price" });
    const skipped = got.skipped.find((s) => s.type.id === "p4");
    expect(skipped.reason).toMatch(/ยังไม่มีราคา/);
  });

  it("ระบุรายแบบชนะราคาที่ดึงมา", () => {
    const got = planFieldUpdate(priced, "standardPrice", { fromActual: "price", overrides: { "D · TYPE 009": 9999000 } });
    const c = got.change.find((x) => x.type.id === "p2");
    expect(c.to).toBe(9999000);
    expect(c.byOverride).toBe(true);
    expect(c.fromRooms).toBe(false);
  });

  it("ราคามีเศษสตางค์ต้องปัด ไม่ใช่ตัดทิ้ง", () => {
    const got = planFieldUpdate([{ id: "x", name: "A · TYPE 001", standardPrice: 0, actual: { price: 2627118.9 } }], "standardPrice", { fromActual: "price" });
    expect(got.change[0].to).toBe(2627119);
  });
});

describe('"ไม่มีค่า" ต้องไม่กลายเป็นศูนย์', () => {
  const t = [{ id: "z", name: "A · TYPE 001", bathrooms: 2, standardPrice: 3000000, actual: { price: null } }];

  it("ราคาที่ยังไม่มี ต้องไม่ถูกเขียนทับเป็น 0", () => {
    const got = planFieldUpdate(t, "standardPrice", { fromActual: "price" });
    expect(got.change).toHaveLength(0);
    expect(got.skipped[0].reason).toMatch(/ยังไม่มีราคา/);
  });

  it("VALUE ที่เป็น null หรือสตริงว่าง ไม่ใช่การสั่งตั้งเป็น 0", () => {
    for (const v of [null, "", "   "]) {
      const got = planFieldUpdate(t, "bathrooms", { value: v });
      expect(got.change, String(v)).toHaveLength(0);
    }
  });
});

describe("ONLY_EMPTY — เติมเฉพาะช่องที่ว่าง", () => {
  const mixed = [
    { id: "e1", name: "D · TYPE 009", standardPrice: 0, sqm: 0, units: 8, actual: { price: 8180260, sqm: 76 } },
    { id: "e2", name: "A · TYPE 001", standardPrice: 2704000, sqm: 26, units: 53, actual: { price: 2578914, sqm: 26 } },
  ];

  it("ไม่เขียนทับราคาที่กรอกไว้แล้ว แม้ห้องจริงจะต่าง", () => {
    const got = planFieldUpdate(mixed, "standardPrice", { fromActual: "price", onlyEmpty: true });
    expect(got.change.map((c) => c.type.id)).toEqual(["e1"]);
    expect(got.skipped[0].reason).toMatch(/มีค่าอยู่แล้ว/);
  });

  it("ไม่สั่ง onlyEmpty ก็ยังเขียนทับเหมือนเดิม", () => {
    const got = planFieldUpdate(mixed, "standardPrice", { fromActual: "price" });
    expect(got.change.map((c) => c.type.id)).toEqual(["e1", "e2"]);
  });

  it("ดึงขนาดจากห้องจริงได้ด้วยตัวเดียวกัน", () => {
    const got = planFieldUpdate(mixed, "sqm", { fromActual: "sqm", onlyEmpty: true });
    expect(got.change.map((c) => [c.type.id, c.to])).toEqual([["e1", 76]]);
  });
});
