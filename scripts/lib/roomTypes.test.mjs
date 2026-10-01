import { describe, expect, it } from "vitest";
import { planTypeNormalization, squashType, tidyType } from "./roomTypes.mjs";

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
    const p = planTypeNormalization([...many(10, "Lobby"), ...many(1, "Robby", 100), ...many(4, "1 Bed", 200), ...many(9, "1 Bedroom", 300)]);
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
    const p = planTypeNormalization(rooms);
    expect(p.changes).toHaveLength(19);
    expect(p.changes.every((c) => c.from === "1Bedroom" && c.to === "1 Bedroom")).toBe(true);
  });

  it("ชื่อไทยสองแบบที่ขึ้นต้นด้วยเลขเดียวกันต้องไม่ถูกรวม (เคสที่กติกาเดิมพลาด)", () => {
    const rooms = [
      ...Array.from({ length: 50 }, (_, i) => r(`a${i}`, "1 ห้องนอน")),
      ...Array.from({ length: 5 }, (_, i) => r(`b${i}`, "1 ห้องนอนมุม")),
    ];
    const p = planTypeNormalization(rooms);
    expect(p.changes).toHaveLength(0);
    expect(p.ambiguous).toHaveLength(0);
  });
});
