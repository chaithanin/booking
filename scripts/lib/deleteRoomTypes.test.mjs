import { describe, expect, it } from "vitest";
import { planTypeDeletion, referencedBy } from "./deleteRoomTypes.mjs";

const types = [
  { id: "1", name: "Studio", units: 0, combinesTypes: "" },
  { id: "2", name: "1 Bedroom", units: 3, combinesTypes: "" },
  { id: "3", name: "2 Bedroom", units: 0, combinesTypes: "" },
  { id: "4", name: "A · TYPE 001", units: 8, combinesTypes: "" },
  { id: "5", name: "A · TYPE 020", units: 0, combinesTypes: "A · TYPE 001 + 2 Bedroom" },
];

describe("referencedBy", () => {
  it("หาแบบที่อ้างชื่อนี้ในช่องรวมแบบห้อง", () => {
    expect(referencedBy("2 Bedroom", types)).toEqual(["A · TYPE 020"]);
  });

  it("ไม่นับตัวเอง", () => {
    expect(referencedBy("A · TYPE 020", types)).toEqual([]);
  });

  it("ช่องว่างซ้ำกับตัวพิมพ์ไม่ทำให้มองไม่เห็น", () => {
    expect(referencedBy("a  ·  type 001", types)).toEqual(["A · TYPE 020"]);
  });
});

describe("planTypeDeletion", () => {
  it("ลบได้เฉพาะแบบที่ไม่มีห้องใช้และไม่ถูกอ้าง", () => {
    const got = planTypeDeletion(types, ["Studio"]);
    expect(got.remove.map((t) => t.id)).toEqual(["1"]);
    expect(got.blocked).toHaveLength(0);
  });

  it("แบบที่ยังมีห้องใช้ต้องไม่ถูกลบ — ห้องจะหลุดจากแม่แบบ", () => {
    const got = planTypeDeletion(types, ["1 Bedroom"]);
    expect(got.remove).toHaveLength(0);
    expect(got.blocked[0].reason).toMatch(/3 ห้อง/);
  });

  it("แบบที่ถูกอ้างในช่องรวมแบบห้องต้องไม่ถูกลบ แม้ไม่มีห้องใช้", () => {
    const got = planTypeDeletion(types, ["2 Bedroom"]);
    expect(got.remove).toHaveLength(0);
    expect(got.blocked[0].reason).toMatch(/A · TYPE 020/);
  });

  it("ชื่อที่ไม่มีอยู่จริงต้องฟ้อง ไม่ใช่เงียบ", () => {
    const got = planTypeDeletion(types, ["Penthouse"]);
    expect(got.notFound).toEqual(["PENTHOUSE"]);
  });

  it("ไม่ระบุชื่อเลย = ไม่เลือกอะไร ไม่ใช่เลือกทั้งหมด", () => {
    for (const n of [[], null, undefined]) expect(planTypeDeletion(types, n).remove).toHaveLength(0);
  });

  it("ขอหลายชื่อพร้อมกัน แยกได้ว่าอันไหนลบได้อันไหนติด", () => {
    const got = planTypeDeletion(types, ["Studio", "1 Bedroom", "2 Bedroom"]);
    expect(got.remove.map((t) => t.name)).toEqual(["Studio"]);
    expect(got.blocked.map((b) => b.type.name)).toEqual(["1 Bedroom", "2 Bedroom"]);
  });

  it("units ที่ไม่ใช่ตัวเลขถือว่าไม่มีห้อง ไม่ใช่กันไว้มั่ว", () => {
    const got = planTypeDeletion([{ id: "9", name: "X", units: null, combinesTypes: "" }], ["X"]);
    expect(got.remove).toHaveLength(1);
  });
});
