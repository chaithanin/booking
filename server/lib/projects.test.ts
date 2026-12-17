import { describe, expect, it } from "vitest";
import { bedroomsFromTypeName, buildingResolver, checkCombines, unitCodeShapeWarning, combinedTotals, formatCombines, parseCombines, renameRoomInShapes, renameRoomsInShapes, summarizeTypeByFloor, bookingStatusFromUnified, compareUnitCodes, copyPlanShapes, countUnits, generateUnitCodes, modeOf, normalizeSettings, planRoomTypesFromRooms, sanitizeShapes, suggestProjectCode, summarizeTypeUsage, unifiedStatus, isClosedRoom, closedRoomBlocksStatus } from "./projects";

describe("unified status", () => {
  it("maps booking statuses to the shared codes", () => {
    expect(unifiedStatus({ status: "Available", note: "" })).toBe("AVAILABLE");
    expect(unifiedStatus({ status: "Pending", note: "" })).toBe("HOLDING");
    expect(unifiedStatus({ status: "Reserved", note: "" })).toBe("RESERVED");
    expect(unifiedStatus({ status: "Waiting Payment", note: "" })).toBe("BOOKED");
    expect(unifiedStatus({ status: "Booked", note: "" })).toBe("SOLD");
    expect(unifiedStatus({ status: "Available", note: "NO ACTIVE" })).toBe("NO_ACTIVE");
    // เงื่อนไขการขายที่พนักงานพิมพ์เอง ไม่ใช่สถานะห้อง — OLYMPUS มี 38 ห้องแบบนี้ (2 พ.ย. 2026)
    // เคยถูกรายงานเป็น MAINTENANCE ทั้งหมด ทั้งที่เป็นห้องขายปกติ
    for (const note of [
      "- Rental Guarantee 7% for 2 Years - 5 year book keeping free. The Developer taking care. - Free 1 year Maintenance fee.",
      "Free 1 year maintenance",
      "Maintenance fee 1 Year",
      "- 5 year book keeping free. - No Assignment fee. - No need to show TT3.",
      "Do not need to pay Sinking Fund, Free 1 Year Maintenance",
    ]) {
      expect(unifiedStatus({ status: "Booked", note }), note.slice(0, 40)).toBe("SOLD");
    }
    // คำสถานะที่อยู่ต้นแท็กยังอ่านได้เหมือนเดิม
    expect(unifiedStatus({ status: "Booked", note: "ห้องมุม | NO ACTIVE" })).toBe("NO_ACTIVE");
    expect(unifiedStatus({ status: "Available", note: "MAINTENANCE - ซ่อมแอร์" })).toBe("MAINTENANCE");
    expect(unifiedStatus({ status: "Available", note: "BLOCKED - under renovation" })).toBe("BLOCKED");
    expect(unifiedStatus({ status: "Booked", note: "รวมเข้ากับห้อง 906-907 ตาม Mango | NO ACTIVE" })).toBe("NO_ACTIVE");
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
    expect(usage.get("studio")).toMatchObject({ name: "Studio", units: 3, available: 2, buildings: ["A", "B"] });
    expect(usage.get("2 bedroom")).toMatchObject({ name: "2 Bedroom", units: 1, available: 0, buildings: ["A"] });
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

describe("compareUnitCodes", () => {
  it("เรียงแบบตัวเลข ไม่ใช่แบบข้อความ", () => {
    expect(["A310", "A33", "A3"].sort(compareUnitCodes)).toEqual(["A3", "A33", "A310"]);
    // Marina: 927 ชั้น 9 มาก่อน 1004 ชั้น 10 — เรียงแบบข้อความจะได้ 1004 ก่อน
    expect(["1004", "927"].sort(compareUnitCodes)).toEqual(["927", "1004"]);
  });
  it("เลขเท่ากันเรียงตามข้อความ ให้ผลเหมือนกันทุกครั้ง", () => {
    expect(["B101", "A101"].sort(compareUnitCodes)).toEqual(["A101", "B101"]);
  });
});

describe("copyPlanShapes", () => {
  const shape = (id: string, room: string, y = 10) => ({
    id, room, type: "rect" as const, points: [{ x: 1, y }, { x: 9, y: y + 8 }], label: { x: 5, y: y + 4 },
  });
  // ชั้น 3 ของ LOVEIT ตึก A — ผังเดียวกับชั้น 4–8
  const floor3 = [shape("s1", "A301", 10), shape("s2", "A302", 10), shape("s3", "A303", 30)];
  const codes3 = ["A301", "A302", "A303"];
  const codes4 = ["A401", "A402", "A403"];

  it("คัดลอกเลขห้องตามตำแหน่งในรายการที่เรียงแล้ว", () => {
    const r = copyPlanShapes(floor3, codes3, codes4);
    expect(r.shapes.map((s) => s.room)).toEqual(["A401", "A402", "A403"]);
    expect(r.mapped).toBe(3);
    expect(r.unmapped).toEqual([]);
  });

  it("คงรูปร่างและพิกัดเดิมไว้ทุกจุด — ผังเหมือนกันจึงไม่ต้องวาดใหม่", () => {
    const r = copyPlanShapes(floor3, codes3, codes4);
    expect(r.shapes[0].points).toEqual(floor3[0].points);
    expect(r.shapes[0].label).toEqual(floor3[0].label);
    expect(r.shapes[0].type).toBe("rect");
    expect(r.shapes[0].id).toBe("s1");
  });

  it("ไม่สนตัวพิมพ์และช่องว่างในรหัสห้อง", () => {
    const r = copyPlanShapes([shape("s1", " a301 ")], ["A301"], ["A401"]);
    expect(r.shapes[0].room).toBe("A401");
  });

  it("ชั้นปลายทางมีห้องน้อยกว่า → ปล่อยเลขห้องว่าง ไม่ใส่เลขผิด", () => {
    // ใส่เลขผิดอันตรายกว่าปล่อยว่าง เพราะลูกค้าจะกดดูผิดห้องโดยไม่มีใครรู้
    const r = copyPlanShapes(floor3, codes3, ["A401", "A402"]);
    expect(r.shapes.map((s) => s.room)).toEqual(["A401", "A402", ""]);
    expect(r.mapped).toBe(2);
    expect(r.unmapped).toEqual(["A303"]);
  });

  it("ชั้นปลายทางมีห้องมากกว่า → คัดลอกได้เท่าที่มีรูปร่าง ส่วนที่เหลือไปวาดเพิ่มเอง", () => {
    const r = copyPlanShapes(floor3, codes3, ["A401", "A402", "A403", "A404"]);
    expect(r.shapes.map((s) => s.room)).toEqual(["A401", "A402", "A403"]);
    expect(r.mapped).toBe(3);
  });

  it("รูปร่างที่ยังไม่ผูกเลขห้องอยู่แล้ว คงว่างไว้ ไม่นับเป็น unmapped", () => {
    const r = copyPlanShapes([shape("s1", "A301"), shape("s2", "")], codes3, codes4);
    expect(r.shapes.map((s) => s.room)).toEqual(["A401", ""]);
    expect(r.unmapped).toEqual([]);
  });

  it("รหัสห้องซ้ำในรายการต้นทางไม่ทำให้การจับคู่เลื่อน", () => {
    const r = copyPlanShapes([shape("s1", "A301"), shape("s2", "A302")], ["A301", "A301", "A302"], codes4);
    expect(r.shapes.map((s) => s.room)).toEqual(["A401", "A402"]);
  });

  it("ไม่มีรูปร่างหรือไม่มีห้องเลยก็ไม่พัง", () => {
    expect(copyPlanShapes([], codes3, codes4).shapes).toEqual([]);
    expect(copyPlanShapes(floor3, [], []).shapes.map((s) => s.room)).toEqual(["", "", ""]);
  });
});

describe("planRoomTypesFromRooms", () => {
  const room = (over: Partial<{ type: string; sizeValue: number; priceTC: number; price: number; building: string }> = {}) =>
    ({ type: "1 Bedroom", sizeValue: 35, priceTC: 3_000_000, price: 0, building: "A", ...over });

  it("จัดกลุ่มตามประเภทที่ห้องใช้จริง และนับจำนวนห้อง", () => {
    const { types } = planRoomTypesFromRooms([
      room({ type: "Studio", sizeValue: 26 }), room({ type: "Studio", sizeValue: 26 }),
      room({ type: "2 Bedroom", sizeValue: 52 }),
    ]);
    expect(types.map((t) => [t.name, t.units])).toEqual([["Studio", 2], ["2 Bedroom", 1]]);
  });

  it("ใช้ค่าที่พบบ่อยสุด ไม่ใช่ค่าเฉลี่ย — ค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง", () => {
    const { types } = planRoomTypesFromRooms([
      room({ sizeValue: 26 }), room({ sizeValue: 50 }), room({ sizeValue: 50 }),
    ]);
    expect(types[0].sqm).toBe(50);          // ค่าเฉลี่ยคือ 42 ซึ่งไม่มีห้องไหนขนาดนั้น
    expect(types[0].sqmRange).toEqual({ min: 26, max: 50 });
  });

  it("ชื่อแบบเดียวกันแต่ตัวพิมพ์ต่างกันถือเป็นแบบเดียว", () => {
    const { types } = planRoomTypesFromRooms([room({ type: "Studio" }), room({ type: "STUDIO" }), room({ type: " studio " })]);
    expect(types).toHaveLength(1);
    expect(types[0].units).toBe(3);
  });

  it("ถอดจำนวนห้องนอนจากชื่อ ถอดไม่ได้คืน null ไม่เดาเป็น 0", () => {
    expect(bedroomsFromTypeName("Studio")).toBe(0);
    expect(bedroomsFromTypeName("2 Bedroom")).toBe(2);
    expect(bedroomsFromTypeName("Pool Villa")).toBeNull();
    const { types } = planRoomTypesFromRooms([room({ type: "Pool Villa" })]);
    expect(types[0].bedrooms).toBeNull();
  });

  it("ข้ามล็อบบี้และห้องที่ยังไม่ตั้งประเภท", () => {
    const { types, skipped } = planRoomTypesFromRooms([
      room(), room({ type: "Lobby" }), room({ type: "robby" }), room({ type: "" }),
    ]);
    expect(types).toHaveLength(1);
    expect(skipped).toEqual({ nonSellable: 2, noType: 1 });
  });

  it("ใช้ priceTC ก่อน ถ้าไม่มีค่อยใช้ price", () => {
    const { types } = planRoomTypesFromRooms([room({ priceTC: 0, price: 2_500_000 }), room({ priceTC: 0, price: 2_500_000 })]);
    expect(types[0].standardPrice).toBe(2_500_000);
  });

  it("นับห้องที่ยังไม่มีขนาด / ราคา ไว้เตือน", () => {
    const { types } = planRoomTypesFromRooms([room(), room({ sizeValue: 0 }), room({ priceTC: 0, price: 0 })]);
    expect(types[0].missingSize).toBe(1);
    expect(types[0].missingPrice).toBe(1);
    // ไม่มีห้องไหนมีขนาดเลย → null ไม่ใช่ 0 ให้ผู้เรียกตัดสินใจเอง
    expect(planRoomTypesFromRooms([room({ sizeValue: 0 })]).types[0].sqm).toBeNull();
  });

  it("บอกว่าแบบไหนมีแม่แบบอยู่แล้ว เพื่อจะได้ไม่สร้างทับ", () => {
    const { types } = planRoomTypesFromRooms([room({ type: "Studio" }), room({ type: "2 Bedroom" })], ["  studio "]);
    expect(types.find((t) => t.name === "Studio")?.exists).toBe(true);
    expect(types.find((t) => t.name === "2 Bedroom")?.exists).toBe(false);
  });

  it("เรียงแบบที่มีห้องเยอะสุดขึ้นก่อน และรวมรายชื่อตึก", () => {
    const { types } = planRoomTypesFromRooms([
      room({ type: "Studio", building: "B" }), room({ type: "Studio", building: "A" }),
      room({ type: "1 Bedroom", building: "A" }),
    ]);
    expect(types[0].name).toBe("Studio");
    expect(types[0].buildings).toEqual(["A", "B"]);
  });

  it("modeOf: ไม่มีค่าที่ใช้ได้คืน null และเสมอกันเลือกค่าน้อยกว่า", () => {
    expect(modeOf([])).toBeNull();
    expect(modeOf([0, -5, NaN, "x"])).toBeNull();
    expect(modeOf([30, 40])).toBe(30);
  });
});

describe("planRoomTypesFromRooms แยกตามตึก", () => {
  const room = (over: Partial<{ type: string; sizeValue: number; priceTC: number; price: number; building: string }> = {}) =>
    ({ type: "Studio", sizeValue: 26, priceTC: 2_000_000, price: 0, building: "A", ...over });

  it("ชื่อประเภทเดียวกันคนละตึกเป็นคนละแบบ และขนาดไม่ปนกัน", () => {
    const rooms = [
      room({ building: "A", sizeValue: 26 }), room({ building: "A", sizeValue: 26 }),
      room({ building: "C", sizeValue: 30 }),
    ];
    const pooled = planRoomTypesFromRooms(rooms).types;
    expect(pooled).toHaveLength(1);
    expect(pooled[0].units).toBe(3);

    const split = planRoomTypesFromRooms(rooms, [], { perBuilding: true }).types;
    expect(split.map((t) => [t.name, t.units, t.sqm])).toEqual([["A · Studio", 2, 26], ["C · Studio", 1, 30]]);
  });

  it("เก็บชื่อประเภทดิบไว้ด้วย และถอดห้องนอนจากชื่อดิบ ไม่ใช่ชื่อที่มีตึกนำหน้า", () => {
    const [t] = planRoomTypesFromRooms([room({ type: "2 Bedroom", building: "B" })], [], { perBuilding: true }).types;
    expect(t.name).toBe("B · 2 Bedroom");
    expect(t.type).toBe("2 Bedroom");
    expect(t.bedrooms).toBe(2);
  });

  it("ห้องที่ไม่ได้ระบุตึก ใช้ชื่อประเภทเฉยๆ ไม่มีคำนำหน้าว่างๆ", () => {
    const [t] = planRoomTypesFromRooms([room({ building: "" })], [], { perBuilding: true }).types;
    expect(t.name).toBe("Studio");
  });

  it("เทียบกับแม่แบบที่มีอยู่ด้วยชื่อเต็มที่มีตึกนำหน้า", () => {
    const types = planRoomTypesFromRooms(
      [room({ building: "A" }), room({ building: "B" })], ["a · studio"], { perBuilding: true },
    ).types;
    expect(types.find((t) => t.name === "A · Studio")?.exists).toBe(true);
    expect(types.find((t) => t.name === "B · Studio")?.exists).toBe(false);
  });

  it("เรียงตามตึกเพื่อให้ไล่ดูเป็นชุดได้", () => {
    const types = planRoomTypesFromRooms(
      [room({ building: "C" }), room({ building: "A", type: "1 Bedroom" }), room({ building: "B" })],
      [], { perBuilding: true },
    ).types;
    expect(types.map((t) => t.buildings[0])).toEqual(["A", "B", "C"]);
  });
});

describe("summarizeTypeByFloor", () => {
  const room = (over: Partial<{ building: string; floor: string; type: string; status: string; note: string }> = {}) =>
    ({ building: "A", floor: "3", type: "Studio", status: "Available", note: "", ...over });

  it("นับห้องของแต่ละ ตึก+ชั้น+แบบ พร้อมจำนวนที่ยังว่าง", () => {
    const cells = summarizeTypeByFloor([
      room(), room(), room({ status: "Booked" }),
      room({ floor: "4" }),
    ]);
    expect(cells).toEqual([
      { building: "A", floor: "3", type: "Studio", units: 3, available: 2 },
      { building: "A", floor: "4", type: "Studio", units: 1, available: 1 },
    ]);
  });

  it("เรียงชั้นแบบเลข ไม่ใช่แบบข้อความ — ชั้น 2 ต้องมาก่อนชั้น 10", () => {
    const cells = summarizeTypeByFloor([room({ floor: "10" }), room({ floor: "2" }), room({ floor: "1" })]);
    expect(cells.map((c) => c.floor)).toEqual(["1", "2", "10"]);
  });

  it("เรียงตึกก่อนชั้น", () => {
    const cells = summarizeTypeByFloor([room({ building: "C", floor: "1" }), room({ building: "A", floor: "8" })]);
    expect(cells.map((c) => [c.building, c.floor])).toEqual([["A", "8"], ["C", "1"]]);
  });

  it("ไม่นับล็อบบี้และห้องที่ยังไม่ตั้งประเภท", () => {
    expect(summarizeTypeByFloor([room({ type: "Lobby" }), room({ type: "" }), room({ type: "robby" })])).toEqual([]);
  });

  it("ชื่อแบบที่ต่างแค่ตัวพิมพ์ถือเป็นแบบเดียว และใช้ชื่อที่เจอครั้งแรก", () => {
    const cells = summarizeTypeByFloor([room({ type: "Studio" }), room({ type: "STUDIO" })]);
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ type: "Studio", units: 2 });
  });

  it("ชั้นที่ไม่ใช่ตัวเลข (เช่น ALL) ไปอยู่ท้ายสุด ไม่ทำให้ลำดับพัง", () => {
    const cells = summarizeTypeByFloor([room({ floor: "ALL" }), room({ floor: "2" })]);
    expect(cells.map((c) => c.floor)).toEqual(["2", "ALL"]);
  });
});

describe("summarizeTypeUsage — ขนาด/ราคาจากห้องจริง", () => {
  const room = (over: Record<string, unknown> = {}) =>
    ({ status: "Available", note: "", type: "Studio", building: "A", sizeValue: 26, price: 0, priceTC: 2_400_000, priceFQ: 2_600_000, priceTQ: 2_500_000, ...over }) as never;

  it("ใช้ค่าที่พบบ่อยสุดของแต่ละโควตา แยกกันคนละช่อง", () => {
    const { usage } = summarizeTypeUsage([
      room(), room(),
      room({ priceTC: 9_000_000, priceFQ: 9_000_000, priceTQ: 9_000_000 }),
    ]);
    expect(usage.get("studio")?.actual).toMatchObject({
      sqm: 26, priceTC: 2_400_000, priceFQ: 2_600_000, priceTQ: 2_500_000,
    });
  });

  it("บอกช่วงขนาดที่พบจริง ไว้เตือนว่าชื่อเดียวกันแต่ขนาดไม่เท่ากัน", () => {
    const { usage } = summarizeTypeUsage([room({ sizeValue: 26 }), room({ sizeValue: 26 }), room({ sizeValue: 30 })]);
    expect(usage.get("studio")?.actual).toMatchObject({ sqm: 26, sqmMin: 26, sqmMax: 30 });
  });

  it("ไม่มีห้องไหนกรอกค่านั้นเลยคืน null ไม่ใช่ 0 — 0 แปลว่าฟรี ซึ่งคนละเรื่องกับไม่รู้", () => {
    const { usage } = summarizeTypeUsage([room({ priceFQ: 0, priceTQ: 0, sizeValue: 0 })]);
    expect(usage.get("studio")?.actual).toMatchObject({ sqm: null, sqmMin: null, sqmMax: null, priceFQ: null, priceTQ: null });
  });

  it("แยกตามแบบ ไม่ปนกัน", () => {
    const { usage } = summarizeTypeUsage([room(), room({ type: "2 Bedroom", sizeValue: 52, priceTC: 5_000_000 })]);
    expect(usage.get("studio")?.actual.sqm).toBe(26);
    expect(usage.get("2 bedroom")?.actual).toMatchObject({ sqm: 52, priceTC: 5_000_000 });
  });

  it("ล็อบบี้ไม่ถูกนับเข้าไปในราคา", () => {
    const { usage } = summarizeTypeUsage([room(), room({ type: "Lobby", priceTC: 1 })]);
    expect(usage.has("lobby")).toBe(false);
    expect(usage.get("studio")?.actual.priceTC).toBe(2_400_000);
  });

  it("ผู้เรียกที่ไม่ได้ดึงช่องขนาด/ราคามา ก็ยังทำงานได้ แค่ได้ null", () => {
    const { usage } = summarizeTypeUsage([{ status: "Available", note: "", type: "Studio", building: "A" }]);
    expect(usage.get("studio")?.actual).toEqual({ sqm: null, sqmMin: null, sqmMax: null, price: null, priceTC: null, priceFQ: null, priceTQ: null });
  });
});

describe("renameRoomInShapes — กรอบบนแปลนต้องตามเลขห้องไปด้วย", () => {
  const shapes = [
    { id: "a", room: "0101", type: "rect" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] },
    { id: "b", room: "0102", type: "rect" as const, points: [{ x: 10, y: 0 }, { x: 20, y: 10 }] },
    { id: "c", room: "", type: "rect" as const, points: [{ x: 20, y: 0 }, { x: 30, y: 10 }] },
  ];

  it("เปลี่ยนเฉพาะกรอบของห้องนั้น ไม่แตะกรอบอื่น", () => {
    const out = renameRoomInShapes(shapes, "0101", "A101")!;
    expect(out.map((s) => s.room)).toEqual(["A101", "0102", ""]);
    // กรอบที่ไม่เกี่ยวต้องเป็นอ็อบเจ็กต์เดิม ไม่ถูกสร้างใหม่โดยไม่จำเป็น
    expect(out[1]).toBe(shapes[1]);
  });

  it("เทียบเลขห้องแบบไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง", () => {
    expect(renameRoomInShapes([{ ...shapes[0], room: " a101 " }], "A101", "B201")![0].room).toBe("B201");
  });

  it("ไม่มีกรอบไหนใช้เลขนั้น คืน null ผู้เรียกจะได้ไม่เขียนทับฐานข้อมูลเปล่าๆ", () => {
    expect(renameRoomInShapes(shapes, "9999", "0109")).toBeNull();
  });

  it("เลขเดิมเท่ากับเลขใหม่ หรือค่าว่าง ไม่ทำอะไร", () => {
    expect(renameRoomInShapes(shapes, "0101", "0101")).toBeNull();
    expect(renameRoomInShapes(shapes, "", "0109")).toBeNull();
    expect(renameRoomInShapes(shapes, "0101", "")).toBeNull();
  });

  it("เปลี่ยนหลายห้องพร้อมกัน (ตอนเปลี่ยนเลขทั้งโครงการ)", () => {
    const out = renameRoomsInShapes(shapes, new Map([["0101", "A101"], ["0102", "A102"]]))!;
    expect(out.map((s) => s.room)).toEqual(["A101", "A102", ""]);
  });

  it("สลับเลขกันระหว่างสองห้องก็ไม่ไหลต่อเป็นทอดๆ", () => {
    // ถ้าแก้ทีละรอบจะกลายเป็นเลขเดียวกันทั้งคู่ — ต้องแทนที่จากของเดิมครั้งเดียว
    const out = renameRoomsInShapes(shapes, new Map([["0101", "0102"], ["0102", "0101"]]))!;
    expect(out.map((s) => s.room)).toEqual(["0102", "0101", ""]);
  });

  it("แผนที่ว่างหรือกรอบว่าง ไม่พัง", () => {
    expect(renameRoomsInShapes(shapes, new Map())).toBeNull();
    expect(renameRoomsInShapes([], new Map([["0101", "A101"]]))).toBeNull();
  });
});

describe("แบบห้องที่รวมห้องติดกัน", () => {
  it("แยกรายชื่อแบบที่เอามารวม ตัดช่องว่าง/ชื่อซ้ำ/ค่าว่าง", () => {
    expect(parseCombines("TYPE 007 + TYPE 008")).toEqual(["TYPE 007", "TYPE 008"]);
    expect(parseCombines("  TYPE 007  +  + type 007 + TYPE 008 ")).toEqual(["TYPE 007", "TYPE 008"]);
    expect(parseCombines("")).toEqual([]);
    expect(parseCombines(null)).toEqual([]);
  });

  it("รวมได้มากสุด 4 แบบ", () => {
    expect(parseCombines("A + B + C + D + E")).toEqual(["A", "B", "C", "D"]);
  });

  it("เก็บกลับเป็นรูปแบบเดียวกันเสมอ ไม่ว่าจะพิมพ์มาแบบไหน", () => {
    expect(formatCombines(parseCombines("TYPE 007+TYPE 008"))).toBe("TYPE 007 + TYPE 008");
  });

  it("ต้องมีอย่างน้อย 2 แบบ ไม่งั้นไม่เรียกว่ารวมห้อง", () => {
    expect(checkCombines(["TYPE 007"], ["TYPE 007", "TYPE 008"]).ok).toBe(false);
    expect(checkCombines([], ["TYPE 007"]).ok).toBe(true); // ว่าง = แบบเดี่ยว ไม่ใช่ข้อผิดพลาด
  });

  it("ห้ามรวมตัวเอง ไม่งั้นขนาดจะเป็นสองเท่าของตัวเองวนไม่จบ", () => {
    const r = checkCombines(["TYPE 013", "TYPE 008"], ["TYPE 013", "TYPE 008"], "TYPE 013");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/itself/);
  });

  it("ชื่อที่ไม่มีอยู่จริงในโครงการถูกตีกลับพร้อมบอกว่าชื่อไหน", () => {
    const r = checkCombines(["TYPE 007", "TYPE 999"], ["TYPE 007", "TYPE 008"]);
    expect(r.ok).toBe(false);
    expect(r.unknown).toEqual(["TYPE 999"]);
  });

  it("เทียบชื่อแบบไม่สนตัวพิมพ์ใหญ่เล็ก", () => {
    expect(checkCombines(["type 007", "TYPE 008"], ["TYPE 007", "TYPE 008"]).ok).toBe(true);
  });

  it("รวมขนาดและราคาเป็นค่าตั้งต้น และปัดทศนิยมไม่ให้เลขเพี้ยน", () => {
    expect(combinedTotals([{ sqm: 38.1, standardPrice: 3_000_000 }, { sqm: 44.2, standardPrice: 3_500_000 }]))
      .toEqual({ sqm: 82.3, standardPrice: 6_500_000 });
  });

  it("แบบที่ยังไม่มีขนาด/ราคา นับเป็น 0 ไม่ทำให้ผลรวมพัง", () => {
    expect(combinedTotals([{ sqm: 38, standardPrice: null }, { sqm: null, standardPrice: 0 }]))
      .toEqual({ sqm: 38, standardPrice: 0 });
  });
});

describe("unitCodeShapeWarning — กันสร้างห้องด้วย prefix ผิด", () => {
  it("เตือนเมื่อความยาวรหัสไม่ตรงกับห้องที่ชั้นนั้นมีอยู่", () => {
    // เคสจริง: ชั้น 1 ตึก A มี 101–124 อยู่แล้ว แต่ prefix ตั้งเป็น "01" เลยจะสร้าง 0101–0112
    const have = Array.from({ length: 24 }, (_, i) => String(101 + i));
    const want = Array.from({ length: 12 }, (_, i) => `01${String(i + 1).padStart(2, "0")}`);
    const w = unitCodeShapeWarning(have, want);
    expect(w).toMatch(/0101/);
    expect(w).toMatch(/101/);
    expect(w).toMatch(/prefix/);
  });

  it("ความยาวตรงกันไม่เตือน", () => {
    expect(unitCodeShapeWarning(["101", "102"], ["103", "104"])).toBeNull();
  });

  it("ชั้นยังไม่มีห้อง หรือไม่มีอะไรจะสร้าง ก็ไม่เตือน", () => {
    expect(unitCodeShapeWarning([], ["0101"])).toBeNull();
    expect(unitCodeShapeWarning(["101"], [])).toBeNull();
  });

  it("ของเดิมยาวไม่เท่ากันอยู่แล้ว ไม่มีมาตรฐานให้เทียบ จึงไม่เตือน", () => {
    expect(unitCodeShapeWarning(["101", "A1001"], ["0101"])).toBeNull();
  });

  it("รหัสที่จะสร้างยาวไม่เท่ากันเอง ก็ไม่เตือน", () => {
    expect(unitCodeShapeWarning(["101"], ["0101", "10101"])).toBeNull();
  });

  it("ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่างหัวท้าย", () => {
    expect(unitCodeShapeWarning([" a101 "], ["A102"])).toBeNull();
  });
});

describe("isClosedRoom — ห้องที่ปิดไม่ให้ซื้อขาย", () => {
  it("หมายเหตุขึ้นต้น NO ACTIVE / BLOCKED / MAINTENANCE = ปิด ไม่ว่าสถานะเดิมคืออะไร", () => {
    for (const note of ["NO ACTIVE", "ห้องมุม | NO ACTIVE", "BLOCKED - under renovation", "MAINTENANCE: pipes"]) {
      expect(isClosedRoom({ status: "Available", note }), note).toBe(true);
    }
  });
  it("ห้องปกติและเงื่อนไขการขายที่มีคำว่า Maintenance fee ไม่ถูกปิด", () => {
    for (const note of ["", "Free 1 year Maintenance fee", "No Assignment fee"]) {
      expect(isClosedRoom({ status: "Available", note }), note).toBe(false);
    }
    expect(isClosedRoom({ status: "Booked", note: "" })).toBe(false);
  });
});

describe("closedRoomBlocksStatus — กันจอง/ขายห้องที่ปิด", () => {
  const closed = { status: "Available", note: "NO ACTIVE" };
  it("ห้องปิดเปลี่ยนเข้า Pending / Reserved / Waiting Payment / Booked ไม่ได้", () => {
    for (const next of ["Pending", "Reserved", "Waiting Payment", "Booked"]) expect(closedRoomBlocksStatus(closed, next), next).toBe(true);
  });
  it("ห้องปิดคืนเป็น Available ได้ และไม่ระบุสถานะ (แก้หมายเหตุ) ได้", () => {
    expect(closedRoomBlocksStatus({ status: "Booked", note: "NO ACTIVE" }, "Available")).toBe(false);
    expect(closedRoomBlocksStatus(closed, undefined)).toBe(false);
  });
  it("สถานะเดิมซ้ำไม่ถูกกัน และห้องปกติไม่ถูกกัน", () => {
    expect(closedRoomBlocksStatus({ status: "Pending", note: "NO ACTIVE" }, "Pending")).toBe(false);
    expect(closedRoomBlocksStatus({ status: "Available", note: "" }, "Booked")).toBe(false);
  });
});
