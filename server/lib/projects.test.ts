import { describe, expect, it } from "vitest";
import { buildingResolver, bookingStatusFromUnified, countUnits, generateUnitCodes, normalizeSettings, sanitizeShapes, suggestProjectCode, summarizeTypeUsage, unifiedStatus } from "./projects";

describe("unified status", () => {
  it("maps booking statuses to the shared codes", () => {
    expect(unifiedStatus({ status: "Available", note: "" })).toBe("AVAILABLE");
    expect(unifiedStatus({ status: "Pending", note: "" })).toBe("HOLDING");
    expect(unifiedStatus({ status: "Reserved", note: "" })).toBe("RESERVED");
    expect(unifiedStatus({ status: "Waiting Payment", note: "" })).toBe("BOOKED");
    expect(unifiedStatus({ status: "Booked", note: "" })).toBe("SOLD");
    expect(unifiedStatus({ status: "Available", note: "NO ACTIVE" })).toBe("NO_ACTIVE");
    expect(unifiedStatus({ status: "Available", note: "blocked by owner" })).toBe("BLOCKED");
    expect(unifiedStatus({ status: "Booked", note: "Maintenance" })).toBe("MAINTENANCE");
  });
  it("round-trips back to booking statuses", () => {
    expect(bookingStatusFromUnified("sold")).toBe("Booked");
    expect(bookingStatusFromUnified("HOLDING")).toBe("Pending");
    expect(bookingStatusFromUnified("BLOCKED")).toBeNull();
  });
  it("counts units per bucket", () => {
    const u = (status: string, note = "", type = "Studio") => ({ status, note, type });
    const c = countUnits([
      u("Available"), u("Available"), u("Pending"),
      u("Reserved"), u("Waiting Payment"), u("Booked"), u("Available", "NO ACTIVE"),
    ]);
    expect(c).toEqual({ total: 7, available: 2, holding: 1, reserved: 1, booked: 1, sold: 1, blocked: 0, inactive: 1, maintenance: 0, lobby: 0 });
  });

  it("ไม่นับล็อบบี้เป็นยูนิตขาย — ฐานข้อมูลเก็บเป็น Available จะทำให้ห้องว่างเกินจริง", () => {
    const u = (status: string, type: string) => ({ status, note: "", type });
    const c = countUnits([
      u("Available", "Studio"), u("Available", "Lobby"), u("Available", "lobby"),
      u("Available", " LOBBY "), u("Available", "Robby"), u("Booked", "2 Bedroom"),
    ]);
    expect(c.total).toBe(2);       // Studio + 2 Bedroom
    expect(c.available).toBe(1);   // นับแค่ Studio ไม่ใช่ 4
    expect(c.sold).toBe(1);
    expect(c.lobby).toBe(4);       // แยกไว้ ไม่ได้ซ่อน
  });

  it("ประเภทห้องที่มีคำว่า lobby ปนอยู่ ยังเป็นยูนิตขาย — เทียบเต็มคำเท่านั้น", () => {
    const c = countUnits([{ status: "Available", note: "", type: "Studio Lobby View" }]);
    expect(c.total).toBe(1);
    expect(c.available).toBe(1);
    expect(c.lobby).toBe(0);
  });
});

describe("unit code generation", () => {
  it("builds prefix + padded sequence", () => {
    expect(generateUnitCodes({ prefix: "01", units: 3 })).toEqual(["0101", "0102", "0103"]);
    expect(generateUnitCodes({ prefix: "12", units: 2, start: 5, pad: 2 })).toEqual(["1205", "1206"]);
    expect(generateUnitCodes({ prefix: "A", units: 2, separator: "-", pad: 3 })).toEqual(["A-001", "A-002"]);
    expect(generateUnitCodes({ prefix: "", units: 0 })).toEqual([]);
  });
  it("suggests project codes", () => {
    expect(suggestProjectCode("Marina")).toBe("MARINA");
    expect(suggestProjectCode("Marina Golden Bay Victoria")).toBe("MARGOLBAYVIC");
    expect(suggestProjectCode("")).toBe("");
  });
});

describe("floor plan shapes", () => {
  it("keeps valid rects/polygons, clamps to 0..100 and drops broken ones", () => {
    const shapes = sanitizeShapes([
      { id: "a", room: "1201", type: "rect", points: [{ x: 10, y: 10 }, { x: 30, y: 25.555 }] },
      { room: "1202", type: "polygon", points: [{ x: -5, y: 0 }, { x: 120, y: 0 }, { x: 50, y: 50 }] },
      { room: "bad", type: "rect", points: [{ x: 1, y: 1 }] },
      { room: "bad2", type: "polygon", points: [{ x: 1, y: 1 }, { x: "x", y: 2 }] },
    ]);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]).toEqual({ id: "a", room: "1201", type: "rect", points: [{ x: 10, y: 10 }, { x: 30, y: 25.56 }] });
    expect(shapes[1].points[0]).toEqual({ x: 0, y: 0 });
    expect(shapes[1].points[1]).toEqual({ x: 100, y: 0 });
    expect(shapes[1].id).toMatch(/^polygon-2-/);
  });
  it("normalizes settings with defaults", () => {
    const s = normalizeSettings({ enableBooking: false, taxPercent: "8", quotationValidityDays: 0, currency: "thb" });
    expect(s.enableBooking).toBe(false);
    expect(s.enableHolding).toBe(true);
    expect(s.taxPercent).toBe(8);
    expect(s.quotationValidityDays).toBe(1);
    expect(s.currency).toBe("THB");
  });
});

describe("building resolver", () => {
  const resolve = buildingResolver([{ projectName: "MARINA CONDOMINIUM", name: "Building A", code: "A" }, { projectName: "Other", name: "Tower 1", code: "" }]);
  it("maps file spellings to the configured building name", () => {
    expect(resolve("MARINA CONDOMINIUM", "A")).toBe("Building A");
    expect(resolve("marina condominium", "BUILDING A")).toBe("Building A");
    expect(resolve("MARINA CONDOMINIUM", "building a")).toBe("Building A");
    expect(resolve("Other", "TOWER 1")).toBe("Tower 1");
  });
  it("keeps unknown buildings and other projects untouched", () => {
    expect(resolve("MARINA CONDOMINIUM", "B")).toBe("B");
    expect(resolve("Other", "A")).toBe("A");
  });
});

describe("summarizeTypeUsage", () => {
  const room = (over: Partial<Parameters<typeof summarizeTypeUsage>[0][number]>) =>
    ({ status: "Available", note: "", type: "Studio", building: "A", ...over }) as Parameters<typeof summarizeTypeUsage>[0][number];

  const rooms = [
    room({ type: "Studio", building: "A" }),
    room({ type: "Studio", building: "B" }),
    room({ type: "Studio", building: "A", status: "Booked" }),
    room({ type: "2 Bedroom", building: "A", status: "Booked" }),
    room({ type: "Lobby", building: "A" }),
    room({ type: "", building: "A" }),
  ];

  it("นับห้องต่อแบบ แยกจำนวนที่ยังว่าง และรวมรายชื่อตึก", () => {
    const { usage } = summarizeTypeUsage(rooms);
    expect(usage.get("studio")).toEqual({ name: "Studio", units: 3, available: 2, buildings: ["A", "B"] });
    expect(usage.get("2 bedroom")).toEqual({ name: "2 Bedroom", units: 1, available: 0, buildings: ["A"] });
  });

  it("ไม่นับล็อบบี้และห้องที่ยังไม่ตั้งประเภท", () => {
    const { usage } = summarizeTypeUsage(rooms);
    expect(usage.has("lobby")).toBe(false);
    expect(usage.size).toBe(2);
  });

  it("บอกประเภทที่ห้องใช้อยู่แต่ยังไม่มีแม่แบบ — เรียงตามจำนวนห้องมากไปน้อย", () => {
    // นี่คือสาเหตุที่หน้า Room Types ขึ้นว่าง: ห้องมีประเภทครบ แต่ตาราง RoomType ไม่มีแถว
    const { untemplated } = summarizeTypeUsage(rooms, []);
    expect(untemplated.map((t) => t.name)).toEqual(["Studio", "2 Bedroom"]);
  });

  it("แบบที่มีแม่แบบแล้วไม่ขึ้นในรายการที่ยังขาด (เทียบชื่อไม่สนตัวพิมพ์/ช่องว่าง)", () => {
    const { untemplated } = summarizeTypeUsage(rooms, [" studio ", "STUDIO"]);
    expect(untemplated.map((t) => t.name)).toEqual(["2 Bedroom"]);
  });

  it("แม่แบบที่ยังไม่มีห้องใช้ ไม่โผล่ใน usage (การ์ดจะขึ้น 0 ห้อง)", () => {
    const { usage } = summarizeTypeUsage(rooms, ["Penthouse"]);
    expect(usage.has("penthouse")).toBe(false);
  });

  it("ตึกว่างไม่ถูกใส่ในรายการตึก", () => {
    const { usage } = summarizeTypeUsage([room({ type: "Studio", building: "  " })]);
    expect(usage.get("studio")?.buildings).toEqual([]);
  });

  it("โน้ต NO ACTIVE / BLOCKED ไม่นับเป็นว่าง", () => {
    const { usage } = summarizeTypeUsage([
      room({ type: "Studio", note: "NO ACTIVE" }),
      room({ type: "Studio", note: "BLOCKED" }),
      room({ type: "Studio" }),
    ]);
    expect(usage.get("studio")).toMatchObject({ units: 3, available: 1 });
  });
});
