import { describe, expect, it } from "vitest";
import { buildMarinaMatrix, marinaUnitsOf, matrixStatusLabel, summarizeMatrix } from "./marinaMatrix";

const room = (Room: string, Status = "Available", extra: Record<string, unknown> = {}) => ({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room, Status, Size: "30", Price: 5000000, ...extra });

describe("marinaUnitsOf", () => {
  it("reads single, hyphenated and note-combined units", () => {
    expect(marinaUnitsOf(room("1001"))).toEqual([1]);
    expect(marinaUnitsOf(room("622-623"))).toEqual([22, 23]);
    expect(marinaUnitsOf(room("4926 - 4927 - 4928"))).toEqual([26, 27, 28]);
    expect(marinaUnitsOf(room("602", "Booked", { Note: "Combined unit 602 - 603 | Contract" }))).toEqual([2, 3]);
    expect(marinaUnitsOf(room("603", "Booked", { Note: "Combined unit 602 - 603" }))).toEqual([2, 3]);
    expect(marinaUnitsOf(room("702", "Booked", { Note: "Combined unit 802 - 803" }))).toEqual([2]); // คนละชั้น → ไม่รวม
  });
});

describe("buildMarinaMatrix", () => {
  const rooms = [
    room("5001"), room("5002", "Booked"), room("5027"), room("5028", "Reserved"),
    room("4901"), room("4902"), room("4903"), room("4926 - 4927 - 4928", "Booked", { Size: "101" }),
    room("602", "Booked", { Note: "Combined unit 602 - 603", Size: "29" }), room("603", "Booked", { Note: "Combined unit 602 - 603", Size: "31" }), room("601"),
    room("615"), room("616", "Pending"), room("617", "Waiting Payment"),
  ];
  const rows = buildMarinaMatrix(rooms);
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  it("orders floors from 50 down to 1 with the special rows", () => {
    expect(rows[0].key).toBe("50");
    expect(rows.map((r) => r.key)).toEqual(expect.arrayContaining(["27-28", "4-5", "3", "2", "1"]));
    expect(byKey["27-28"].kind).toBe("pool");
    expect(byKey["4-5"].kind).toBe("facilities");
    expect(byKey["1"].kind).toBe("parking");
    expect(rows.findIndex((r) => r.key === "29") < rows.findIndex((r) => r.key === "27-28")).toBe(true);
    expect(rows.findIndex((r) => r.key === "27-28") < rows.findIndex((r) => r.key === "26")).toBe(true);
    expect(byKey["50"].core).toBe("SKY LOUNGE");
  });
  it("places units on the correct side and column", () => {
    const f50 = byKey["50"];
    expect(f50.right[0]).toMatchObject({ kind: "unit", code: "5001", status: "AVAILABLE" });
    expect(f50.right[1]).toMatchObject({ kind: "unit", code: "5002", status: "SOLD" });
    expect(f50.left[13]).toMatchObject({ kind: "unit", code: "5028", status: "RESERVED" }); // 28 ติดแกน
    expect(f50.left[12]).toMatchObject({ kind: "unit", code: "5027" });
    expect(f50.left[0].kind).toBe("empty");
  });
  it("merges combined units into one spanning cell", () => {
    const f49 = byKey["49"];
    expect(f49.left[11]).toMatchObject({ kind: "unit", code: "4926 - 4927 - 4928", span: 3, size: 101 });
    expect(f49.left[12].kind).toBe("covered");
    expect(f49.left[13].kind).toBe("covered");
    const f6 = byKey["6"];
    expect(f6.right[1]).toMatchObject({ kind: "unit", code: "602 - 603", span: 2, size: 60, status: "SOLD" });
    expect(f6.right[2].kind).toBe("covered");
    expect(f6.right[0]).toMatchObject({ code: "601" });
  });
  it("derives GARDEN cells where the floor below is wider", () => {
    // ชั้น 50 มีถึงห้อง 02 ฝั่งขวา, ชั้น 49 มีถึง 03 → GARDEN ที่ช่อง 03 ของชั้น 50
    expect(byKey["50"].right[2].kind).toBe("garden");
    // ฝั่งซ้าย: ชั้น 50 นอกสุดคือ 27 (ดัชนี 12), ชั้น 49 นอกสุด 26 (ดัชนี 11) → GARDEN ที่ดัชนี 11
    expect(byKey["50"].left[11].kind).toBe("garden");
    expect(byKey["49"].right[3].kind).toBe("empty"); // ชั้น 48 ไม่มีห้อง → ไม่มี garden
  });
  it("shows floors 27-28 as unit rows when rooms exist there", () => {
    const withPoolRooms = buildMarinaMatrix([...rooms, room("2801"), room("2728")]);
    const keys = withPoolRooms.map((r) => r.key);
    expect(keys).toContain("28");
    expect(keys).toContain("27");
    expect(keys).not.toContain("27-28");
    expect(keys).toContain("4-5"); // ชั้นอื่นยังเป็นแถวพิเศษ
  });
  it("maps app statuses to matrix labels and counts them", () => {
    expect(matrixStatusLabel("Booked")).toBe("SOLD");
    expect(matrixStatusLabel("Waiting Payment")).toBe("BOOKED");
    expect(matrixStatusLabel("Pending")).toBe("HOLDING");
    expect(summarizeMatrix(rooms)).toEqual({ AVAILABLE: 7, HOLDING: 1, RESERVED: 1, BOOKED: 1, SOLD: 4, INACTIVE: 0 });
  });
});

describe("ห้องที่ถูกกลืนไปกับห้องรวม (ปิดไม่ขายแล้ว)", () => {
  /**
   * หลังรวมห้องตาม Mango (2 พ.ย. 2026) ฐานข้อมูลมีทั้งห้องรวม "2024-2025" และห้องเดิม "2025"
   * ที่ถูกปิดไว้ (สคริปต์ไม่ลบห้อง เพื่อไม่ให้ประวัติหาย) ห้องที่ถูกปิดจึงไปทับช่องที่
   * ห้องรวมกินไปแล้ว ทำให้แถวนั้นมี 15 ช่องขณะที่แถวอื่นมี 14 ช่อง — ตารางเบี้ยวทั้งอาคาร
   */
  const closed = (Room: string, partner: string) =>
    room(Room, "Reserved", { Note: `รวมเข้ากับห้อง ${partner} ตาม Mango | NO ACTIVE` });

  const rooms = [
    room("2024-2025", "Booked", { Size: "59.70" }), closed("2025", "2024-2025"),
    room("4501-4502-4503", "Booked", { Size: "95.08" }), closed("4502", "4501-4502-4503"), closed("4503", "4501-4502-4503"),
    room("2004-2005", "Booked", { Size: "58.14" }), room("2005- NO ACTIVE", "Reserved", { Note: "NO ACTIVE" }),
    room("906-907", "Booked", { Size: "58.14" }), room("907 NO ACTICE", "Reserved", { Note: "NO ACTIVE" }),
    room("2001"), room("2002"),
  ];
  const rows = buildMarinaMatrix(rooms);
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));

  /** จำนวน <td> ที่แถวนี้จะพิมพ์ออกมา — ช่อง covered ไม่พิมพ์ ช่องห้องพิมพ์ช่องเดียวแต่กิน span */
  const columns = (cells: typeof byKey["20"]["left"]) =>
    cells.reduce((n, c) => n + (c.kind === "covered" ? 0 : c.kind === "unit" ? c.span : 1), 0);

  it("ทุกแถวต้องกว้าง 14 ช่องเท่ากันทั้งสองฝั่ง", () => {
    for (const r of rows.filter((x) => x.kind === "units")) {
      expect(columns(r.left), `ฝั่งซ้ายชั้น ${r.key}`).toBe(14);
      expect(columns(r.right), `ฝั่งขวาชั้น ${r.key}`).toBe(14);
    }
  });

  it("ห้องรวมยังกินสองช่องและห้องที่ถูกปิดไม่มาแทรก", () => {
    const f20 = byKey["20"];
    expect(f20.left[9]).toMatchObject({ kind: "unit", code: "2024-2025", span: 2 });
    expect(f20.left[10]).toMatchObject({ kind: "covered" });
  });

  it("ห้องรวมสามห้องกินสามช่อง", () => {
    const f45 = byKey["45"];
    expect(f45.right[0]).toMatchObject({ kind: "unit", code: "4501-4502-4503", span: 3 });
    expect(f45.right[1]).toMatchObject({ kind: "covered" });
    expect(f45.right[2]).toMatchObject({ kind: "covered" });
  });

  it("ขนาดของช่องห้องรวมไม่ถูกนับซ้ำกับห้องที่ถูกปิด", () => {
    const cell = byKey["20"].left[9];
    expect(cell.kind === "unit" && cell.size).toBe(59.7);
  });

  it("ห้องที่ปิดแล้วไม่ถูกนับเป็นห้องจองในสรุป", () => {
    const sum = summarizeMatrix(rooms);
    expect(sum.RESERVED).toBe(0);
    expect(sum.INACTIVE).toBe(5); // 2025, 4502, 4503, "2005- NO ACTIVE", "907 NO ACTICE"
  });
});
