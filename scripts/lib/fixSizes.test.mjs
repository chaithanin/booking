import { describe, expect, it } from "vitest";
import { correctSizeFor, floorOf, offPlanFloor, planSizeFix, suffixOf, toCsv } from "./fixSizes.mjs";

const types = [
  { building: "D", type: "TYPE 001", sqm: 26, bedrooms: 0 },
  { building: "D", type: "TYPE 003", sqm: 37, bedrooms: 1 },
  { building: "D", type: "TYPE 005", sqm: 45, bedrooms: 1 },
  { building: "D", type: "TYPE 006", sqm: 32, bedrooms: 1 },
  { building: "D", type: "TYPE 007", sqm: 50, bedrooms: 2 },
  { building: "D", type: "TYPE 008", sqm: 60, bedrooms: 2 },
  { building: "D", type: "TYPE 009", sqm: 76, bedrooms: 2 },
];
const room = (over = {}) => ({ id: "r", Room: "D309", Building: "D", SizeValue: 39, Type: "1 Bedroom", ...over });

describe("correctSizeFor", () => {
  it("แก้ขนาดที่เพี้ยนให้ตรงแผ่น เมื่อมีขนาดใกล้ตัวเดียว", () => {
    expect(correctSizeFor(room({ SizeValue: 39 }), types).sqm).toBe(37);
    expect(correctSizeFor(room({ SizeValue: 34 }), types).sqm).toBe(32);
    expect(correctSizeFor(room({ SizeValue: 62 }), types).sqm).toBe(60);
  });

  it("ขนาดอย่างเดียวพาไปผิดได้ — ห้องตึก D ที่ระบบเก็บ 49 ใกล้ 50 มากกว่า 45 ทั้งที่ผังบอกว่าเป็น 45", () => {
    // เคสจริง: D015 ในผังเป็นสีม่วง = TYPE 005 (45) แต่ระบบเก็บ 49 ซึ่งห่างจาก 50 แค่ 1
    expect(correctSizeFor(room({ Room: "D315", SizeValue: 49 }), types).sqm).toBe(50);
    // ผังแก้ให้ถูกได้
    expect(correctSizeFor(room({ Room: "D315", SizeValue: 49 }), types, { suffixMap: { D: { "15": "TYPE 005" } } }).sqm).toBe(45);
  });

  it("ขนาดถูกอยู่แล้วก็คืนค่าเดิม ไม่ใช่ null", () => {
    const got = correctSizeFor(room({ SizeValue: 26 }), types);
    expect(got.sqm).toBe(26);
    expect(got.reason).toMatch(/ตรงอยู่แล้ว/);
  });

  it("ผังชนะทุกกติกา — รู้แบบแล้วใช้ขนาดของแบบนั้นเลย ไม่ต้องเดาจากขนาดเดิม", () => {
    const got = correctSizeFor(room({ Room: "D306", SizeValue: 56 }), types, { suffixMap: { D: { "06": "TYPE 007" } } });
    expect(got.sqm).toBe(50);
    expect(got.byPlan).toBe(true);
  });

  it("อยู่กึ่งกลางระหว่างสองขนาด ไม่เดาให้", () => {
    // 55 ห่างจาก 50 และ 60 เท่ากัน
    const got = correctSizeFor(room({ SizeValue: 55 }), types, { tolerance: 5 });
    expect(got.sqm).toBeNull();
    expect(got.reason).toMatch(/กึ่งกลาง/);
  });

  it("ห่างจากทุกขนาดเกินพิสัย ไม่แก้ — เคสจริงคือห้องตึก D ที่ระบบเก็บ 56", () => {
    const got = correctSizeFor(room({ SizeValue: 56 }), types, { tolerance: 2 });
    expect(got.sqm).toBeNull();
    expect(got.reason).toMatch(/ใกล้สุด/);
  });

  it("ไม่ข้ามไปหยิบขนาดของตึกอื่น", () => {
    expect(correctSizeFor(room({ Building: "C", SizeValue: 39 }), types).sqm).toBeNull();
  });

  it("ผังระบุแบบที่ไม่มีอยู่จริง ต้องไม่เงียบ", () => {
    const got = correctSizeFor(room(), types, { suffixMap: { D: { "09": "TYPE 999" } } });
    expect(got.sqm).toBeNull();
    expect(got.reason).toMatch(/TYPE 999/);
  });
});

describe("planSizeFix", () => {
  it("แยกเป็นกอง แก้ / ถูกอยู่แล้ว / ชี้ชัดไม่ได้ และข้ามล็อบบี้", () => {
    const p = planSizeFix([
      room({ id: "1", Room: "D309", SizeValue: 39 }),
      room({ id: "2", Room: "D301", SizeValue: 26 }),
      room({ id: "3", Room: "D306", SizeValue: 56 }),
      room({ id: "4", Room: "D300", SizeValue: 0, Type: "Lobby" }),
    ], types, { tolerance: 2 });
    expect(p.change.map((c) => [c.room.Room, c.from, c.to])).toEqual([["D309", 39, 37]]);
    expect(p.same.map((r) => r.Room)).toEqual(["D301"]);
    expect(p.unsure.map((u) => u.room.Room)).toEqual(["D306"]);
  });
});

describe("toCsv", () => {
  it("ออกมาเป็นคอลัมน์ Project, Room, Size เท่านั้น — ช่องอื่นของห้องจึงไม่ถูกแตะตอนนำเข้า", () => {
    const csv = toCsv([{ room: { Room: "D309" }, to: 37 }], "Project LOVEIT");
    expect(csv).toBe("Project,Room,Size\nProject LOVEIT,D309,37\n");
  });

  it("ชื่อโครงการที่มีจุลภาคถูกครอบด้วยเครื่องหมายคำพูด", () => {
    expect(toCsv([{ room: { Room: "D1" }, to: 26 }], 'A,B')).toContain('"A,B"');
  });

  it("suffixOf อ่านเลขท้ายห้อง", () => {
    expect(suffixOf("D309")).toBe("09");
  });
});

describe("floorOf", () => {
  it("อ่านชั้นจากรหัสห้อง — A115 = ชั้น 1 ตำแหน่ง 15", () => {
    expect(floorOf("A115")).toBe(1);
    expect(floorOf("A315")).toBe(3);
    expect(floorOf("D801")).toBe(8);
  });

  it("รหัสที่ไม่มีตัวอักษรนำก็อ่านได้ — ห้องเพี้ยนอย่าง 0101 คือชั้น 1", () => {
    expect(floorOf("0101")).toBe(1);
  });

  it("รหัสสองหลักคือไม่มีชั้น ต้องคืน null ไม่ใช่เดา", () => {
    expect(floorOf("15")).toBeNull();
    expect(floorOf("")).toBeNull();
    expect(floorOf("LOBBY")).toBeNull();
  });
});

describe("offPlanFloor", () => {
  it("ชั้น 1–2 ยังเชื่อผังชั้น 3 ไม่ได้", () => {
    expect(offPlanFloor("A115")).toBe(true);
    expect(offPlanFloor("A215")).toBe(true);
  });

  it("ชั้น 3 ขึ้นไปผังเหมือนกัน", () => {
    for (const c of ["A315", "A415", "A815"]) expect(offPlanFloor(c), c).toBe(false);
  });

  it("อ่านชั้นไม่ได้ ไม่ถือว่าน่าสงสัย", () => {
    expect(offPlanFloor("LOBBY")).toBe(false);
  });
});

describe("planSizeFix ติดธงห้องชั้น 1–2", () => {
  const types = [{ building: "A", type: "TYPE 003", sqm: 30 }];
  const suffixMap = { A: { "20": "TYPE 003" } };

  it("ห้องชั้น 1 ที่แก้ตามผังถูกติดธง offPlan ไว้ให้คนตรวจ", () => {
    const got = planSizeFix([{ Building: "A", Room: "A120", SizeValue: 36 }], types, { suffixMap });
    expect(got.change).toHaveLength(1);
    expect(got.change[0].offPlan).toBe(true);
    expect(got.change[0].bigJump).toBe(true);
  });

  it("ห้องชั้น 3 ขึ้นไปไม่ติดธง", () => {
    const got = planSizeFix([{ Building: "A", Room: "A520", SizeValue: 36 }], types, { suffixMap });
    expect(got.change[0].offPlan).toBe(false);
  });
});
