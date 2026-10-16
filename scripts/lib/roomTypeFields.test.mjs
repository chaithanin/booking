import { describe, expect, it } from "vitest";
import { buildingOfType, comparableName, planFieldUpdate } from "./roomTypeFields.mjs";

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
    expect(() => planFieldUpdate(types, "standardPrice", { value: 1 })).toThrow(/bathrooms/);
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
