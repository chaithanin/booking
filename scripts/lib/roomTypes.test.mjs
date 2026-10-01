import { describe, expect, it } from "vitest";
import { TYPE_ALIASES, planTypeNormalization, squashType, tidyType } from "./roomTypes.mjs";

const room = (o) => ({ id: o.id ?? `id-${o.Room}`, version: o.version ?? 1, Project: "Project LOVEIT", Building: "A", ...o });
const many = (n, type, start = 1) => Array.from({ length: n }, (_, i) => room({ Room: `A${start + i}`, Type: type }));

describe("เทียบว่าเป็นประเภทห้องเดียวกันไหม", () => {
  it("ตัดอักขระที่ไม่ใช่ตัวอักษร/ตัวเลขแล้วเทียบ", () => {
    expect(squashType("1 Bedroom")).toBe(squashType("1Bedroom"));
    expect(squashType("2-Bedroom")).toBe(squashType("2 Bedroom"));
    expect(squashType(" studio ")).toBe(squashType("Studio"));
  });

  it("ชื่อภาษาไทยที่ต่างกันต้องไม่ยุบมาเหมือนกัน — เก็บตัวอักษรทุกภาษา ไม่ใช่แค่ A-Z", () => {
    expect(squashType("1 ห้องนอน")).not.toBe(squashType("1 ห้องนอนมุม"));
    expect(squashType("1 ห้องนอน")).not.toBe(squashType("2 ห้องนอน"));
    expect(squashType("สตูดิโอ")).not.toBe("");            // ไม่ถูกตัดทิ้งทั้งคำ
    expect(squashType("สตูดิโอ")).not.toBe(squashType("1 ห้องนอน"));
    // ชื่อไทยที่ต่างกันแค่ช่องว่าง ยังถือว่าเหมือนกัน
    expect(squashType(" 1 ห้องนอน ")).toBe(squashType("1ห้องนอน"));
  });

  it("คำไทยที่ต่างกันแค่วรรณยุกต์หรือสระต้องไม่ถูกมองว่าเหมือนกัน — ไม่เดาว่าพิมพ์ผิด", () => {
    expect(squashType("ห้อง")).not.toBe(squashType("หอง"));
    expect(squashType("ห้องนอน")).not.toBe(squashType("หองนอน"));
    expect(squashType("สตูดิโอ")).not.toBe(squashType("สตดโอ"));
    // วรรณยุกต์ยังอยู่ในค่าที่ยุบแล้ว อ่านออกและเอาไปทำ key ตารางแมปได้
    expect(squashType("1 ห้องนอน")).toBe("1ห้องนอน");
  });

  it("ชื่อไทยกับอังกฤษความหมายเดียวกันไม่ถูกรวมอัตโนมัติ — เป็นการตัดสินใจของคน", () => {
    expect(squashType("1 ห้องนอน")).not.toBe(squashType("1 Bedroom"));
    expect(squashType("สตูดิโอ")).not.toBe(squashType("Studio"));
  });

  it("ประเภทที่สะกดต่างกันจริงต้องไม่ถูกมองว่าเหมือนกัน", () => {
    expect(squashType("1 Bed")).not.toBe(squashType("1 Bedroom"));
    expect(squashType("Lobby")).not.toBe(squashType("Robby"));
    expect(squashType("Studio")).not.toBe(squashType("Studio Plus"));
  });

  it("จัดรูปแค่ช่องว่าง ไม่เปลี่ยนความหมาย", () => {
    expect(tidyType("  1   Bedroom  ")).toBe("1 Bedroom");
    expect(tidyType("Studio")).toBe("Studio");
  });
});

describe("วางแผนรวมประเภทห้อง", () => {
  it("เคสจริง LOVEIT — 1Bedroom 2 ห้อง รวมเข้ากับ 1 Bedroom 180 ห้อง", () => {
    const rooms = [...many(180, "1 Bedroom"), ...many(2, "1Bedroom", 500)];
    const p = planTypeNormalization(rooms);
    expect(p.changes).toHaveLength(2);
    expect(p.changes.every((c) => c.from === "1Bedroom" && c.to === "1 Bedroom")).toBe(true);
    expect(p.unchanged).toBe(180);
  });

  it("เสียงข้างมากเป็นคนเลือกค่ามาตรฐาน ไม่ใช่ลำดับตัวอักษร", () => {
    const p = planTypeNormalization([...many(5, "STUDIO"), ...many(1, "Studio", 100)]);
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0]).toMatchObject({ from: "Studio", to: "STUDIO" });
  });

  it("ใช้เท่ากันถือว่ากำกวม ไม่แก้อะไรเลย แล้วรายงานไว้", () => {
    const p = planTypeNormalization([...many(3, "Studio"), ...many(3, "STUDIO", 100)]);
    expect(p.changes).toHaveLength(0);
    expect(p.ambiguous).toHaveLength(1);
    expect(p.ambiguous[0].spellings.map((s) => s[0]).sort()).toEqual(["STUDIO", "Studio"]);
  });

  it("กรณีกำกวมสั่งทับได้ด้วย overrides", () => {
    const rooms = [...many(3, "Studio"), ...many(3, "STUDIO", 100)];
    const p = planTypeNormalization(rooms, { overrides: { STUDIO: "Studio" } });
    expect(p.ambiguous).toHaveLength(0);
    expect(p.changes).toHaveLength(3);
    expect(p.changes.every((c) => c.to === "Studio")).toBe(true);
  });

  it("ประเภทที่สะกดต่างกันจริงไม่ถูกรวม — Lobby กับ Robby อยู่คนละกลุ่ม", () => {
    // ปิดตารางแมปเพื่อทดสอบกติกาสะกดอัตโนมัติล้วน ๆ (ตารางแมปมีเทสของตัวเองด้านล่าง)
    const p = planTypeNormalization(
      [...many(10, "Lobby"), ...many(1, "Robby", 100), ...many(4, "1 Bed", 200), ...many(9, "1 Bedroom", 300)],
      { aliases: {} },
    );
    expect(p.changes).toHaveLength(0);
    expect(p.ambiguous).toHaveLength(0);
  });

  it("ช่องว่างเกินถูกจัดรูปแม้มีสะกดเดียว", () => {
    const p = planTypeNormalization([room({ Room: "A1", Type: " Studio " }), room({ Room: "A2", Type: "Studio" })]);
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0]).toMatchObject({ from: " Studio ", to: "Studio" });
  });

  it("ไม่แตะห้องที่ยังไม่ได้ตั้งประเภท", () => {
    const p = planTypeNormalization([room({ Room: "A1", Type: "" }), room({ Room: "A2", Type: "   " }), room({ Room: "A3", Type: "1Bedroom" }), ...many(5, "1 Bedroom", 100)]);
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0].room).toBe("A3");
  });

  it("พา id และ version มาด้วย เพื่อให้ PATCH ตรวจการแก้ทับกันได้", () => {
    const p = planTypeNormalization([room({ id: "cuid1", version: 7, Room: "A1", Type: "1Bedroom" }), ...many(3, "1 Bedroom", 100)]);
    expect(p.changes[0]).toMatchObject({ id: "cuid1", version: 7 });
  });

  it("รายงานประเภททั้งหมดพร้อมจำนวน ไว้ให้คนไล่ดูสิ่งที่กติกาไม่ครอบ", () => {
    const p = planTypeNormalization([...many(3, "Studio"), ...many(1, "1 Bed", 100), ...many(2, "1 Bedroom", 200)]);
    expect(p.allTypes).toEqual([["Studio", 3], ["1 Bedroom", 2], ["1 Bed", 1]]);
  });

  it("ไม่มีห้องก็ไม่ throw", () => {
    expect(planTypeNormalization([])).toMatchObject({ changes: [], groups: [], ambiguous: [], unchanged: 0 });
    expect(planTypeNormalization(undefined).changes).toEqual([]);
  });
});

describe("ข้อมูลจริงที่มีชื่อประเภทภาษาไทยปนอยู่", () => {
  const r = (id, Type, Project = "P") => ({ id, version: 1, Project, Building: "A", Room: id, Type });

  it("รวมแค่คู่อังกฤษที่สะกดต่างกัน ไม่แตะชื่อไทย", () => {
    const rooms = [
      ...Array.from({ length: 1705 }, (_, i) => r(`en${i}`, "1 Bedroom")),
      ...Array.from({ length: 19 }, (_, i) => r(`en2${i}`, "1Bedroom")),
      ...Array.from({ length: 571 }, (_, i) => r(`th${i}`, "1 ห้องนอน")),
      ...Array.from({ length: 64 }, (_, i) => r(`th2${i}`, "สตูดิโอ")),
      ...Array.from({ length: 15 }, (_, i) => r(`th3${i}`, "2 ห้องนอน")),
      ...Array.from({ length: 10 }, (_, i) => r(`th4${i}`, "2 ห้องนอน combine")),
    ];
    // ไม่ส่งตารางแมป = ไม่มีคำสั่งจากผู้ดูแล ชื่อไทยต้องไม่ถูกแตะ
    const p = planTypeNormalization(rooms, { aliases: {} });
    expect(p.changes).toHaveLength(19);
    expect(p.changes.every((c) => c.from === "1Bedroom" && c.to === "1 Bedroom")).toBe(true);
  });

  it("ชื่อไทยสองแบบที่ขึ้นต้นด้วยเลขเดียวกันต้องไม่ถูกรวม (เคสที่กติกาเดิมพลาด)", () => {
    const rooms = [
      ...Array.from({ length: 50 }, (_, i) => r(`a${i}`, "1 ห้องนอน")),
      ...Array.from({ length: 5 }, (_, i) => r(`b${i}`, "1 ห้องนอนมุม")),
    ];
    const p = planTypeNormalization(rooms, { aliases: {} });
    expect(p.changes).toHaveLength(0);
    expect(p.ambiguous).toHaveLength(0);
  });
});

describe("ตารางแมปชื่อคนละภาษาที่ผู้ดูแลระบบยืนยัน", () => {
  const r = (id, Type) => ({ id, version: 1, Project: "P", Building: "A", Room: id, Type });
  const bulk = (prefix, type, n) => Array.from({ length: n }, (_, i) => r(`${prefix}${i}`, type));

  it("แปลงสามประเภทที่ยืนยันไว้", () => {
    const p = planTypeNormalization([
      ...bulk("a", "1 ห้องนอน", 5), ...bulk("b", "1 Bedroom", 50),
      ...bulk("c", "สตูดิโอ", 3), ...bulk("d", "Studio", 40),
      ...bulk("e", "2 ห้องนอน", 2), ...bulk("f", "2 Bedroom", 30),
    ]);
    const to = (from) => p.changes.filter((c) => c.from === from).map((c) => c.to);
    expect(to("1 ห้องนอน")).toEqual(Array(5).fill("1 Bedroom"));
    expect(to("สตูดิโอ")).toEqual(Array(3).fill("Studio"));
    expect(to("2 ห้องนอน")).toEqual(Array(2).fill("2 Bedroom"));
    expect(p.changes).toHaveLength(10);
  });

  it('"2 ห้องนอน combine" ไม่ถูกจับไปรวมกับ "2 ห้องนอน" — เทียบตรงทั้งคำ ไม่ใช่คำขึ้นต้น', () => {
    const p = planTypeNormalization([
      ...bulk("a", "2 ห้องนอน combine", 10), ...bulk("b", "2 Bedroom", 30),
    ]);
    expect(p.changes).toHaveLength(0);
  });

  it('"1 Bed" ถูกรวมเข้า "1 Bedroom" ตามที่ผู้ดูแลยืนยัน', () => {
    const p = planTypeNormalization([...bulk("a", "1 Bed", 15), ...bulk("c", "1 Bedroom", 100)]);
    expect(p.changes).toHaveLength(15);
    expect(p.changes.every((c) => c.from === "1 Bed" && c.to === "1 Bedroom" && c.reason === "alias")).toBe(true);
  });

  it('ประเภทที่ยังไม่ได้ยืนยันต้องไม่ถูกแตะ — "1 ห้องนอนมุม" และ "1 Bedroom Corner"', () => {
    const p = planTypeNormalization([
      ...bulk("a", "1 ห้องนอนมุม", 4), ...bulk("b", "1 Bedroom Corner", 75), ...bulk("c", "1 Bedroom", 100),
    ]);
    expect(p.changes).toHaveLength(0);
  });

  it("ชื่อไทยที่ต่างกันแค่ช่องว่างก็ถูกแมปด้วย", () => {
    const p = planTypeNormalization([r("x", "1ห้องนอน"), r("y", " 1 ห้องนอน "), ...bulk("b", "1 Bedroom", 10)]);
    expect(p.changes.map((c) => c.to)).toEqual(["1 Bedroom", "1 Bedroom"]);
  });

  it("บอกเหตุผลของการเปลี่ยนแยกกัน — alias กับ spelling", () => {
    const p = planTypeNormalization([
      r("a", "1 ห้องนอน"), r("b", "1Bedroom"), ...bulk("c", "1 Bedroom", 10),
    ]);
    expect(p.changes.find((c) => c.from === "1 ห้องนอน").reason).toBe("alias");
    expect(p.changes.find((c) => c.from === "1Bedroom").reason).toBe("spelling");
  });

  it("ปิดตารางแมปได้ด้วย aliases: {}", () => {
    const rooms = [...bulk("a", "1 ห้องนอน", 5), ...bulk("b", "1 Bedroom", 50)];
    expect(planTypeNormalization(rooms, { aliases: {} }).changes).toHaveLength(0);
    expect(planTypeNormalization(rooms).changes).toHaveLength(5);
  });

  it("ตารางแมปมีเฉพาะสี่รายการที่ยืนยัน ไม่มีอย่างอื่นแอบอยู่", () => {
    expect(Object.keys(TYPE_ALIASES)).toHaveLength(4);
    expect(Object.values(TYPE_ALIASES).sort()).toEqual(["1 Bedroom", "1 Bedroom", "2 Bedroom", "Studio"]);
    // ผู้ดูแลระบบยืนยันว่าสองตัวนี้ไม่ต้องรวม
    expect(TYPE_ALIASES[squashType("2 ห้องนอน combine")]).toBeUndefined();
    expect(TYPE_ALIASES[squashType("1 Bedroom Corner")]).toBeUndefined();
  });

  it("เคสข้อมูลจริงทั้งชุด — ต้องแก้ 686 ห้อง", () => {
    const dist = [["1 Bedroom", 1705], ["1 ห้องนอน", 571], ["Studio", 484], ["2 Bedroom", 185],
      ["1 Bedroom Corner", 75], ["สตูดิโอ", 64], ["Auphoria Villa", 42], ["Bliss Love Villa", 21],
      ["Lobby", 21], ["1Bedroom", 19], ["2Bedroom", 17], ["1 Bed", 15], ["2 ห้องนอน", 15],
      ["2 ห้องนอน combine", 10], ["Cosmica Villa", 6], ["Main Project", 6]];
    const rooms = [];
    let n = 0;
    for (const [t, c] of dist) for (let i = 0; i < c; i++) rooms.push(r(`c${++n}`, t));
    const p = planTypeNormalization(rooms);
    expect(rooms).toHaveLength(3256);
    expect(p.changes).toHaveLength(701);          // 19 + 571 + 64 + 17 + 15 + 15(1 Bed)
    expect(p.changes.filter((c) => c.reason === "alias")).toHaveLength(665);
    expect(p.changes.filter((c) => c.reason === "spelling")).toHaveLength(36);
    expect(p.ambiguous).toHaveLength(0);
    // ประเภทที่ผู้ดูแลยืนยันว่าไม่ต้องรวม และประเภทที่เป็นชื่อเฉพาะ ต้องไม่ถูกแตะเลย
    for (const t of ["2 ห้องนอน combine", "1 Bedroom Corner", "Lobby", "Auphoria Villa", "Main Project"]) {
      expect(p.changes.filter((c) => c.from === t)).toHaveLength(0);
    }
  });
});
