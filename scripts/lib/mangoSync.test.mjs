import { describe, expect, it } from "vitest";
import { ACTIVE_STATUSES, applyMapStatuses, buildingMatches, comparableCode, formatOneSidedRooms, isNonSellableType, mapMangoStatus, planRoomSync, resolveBuildingName, roomKey, splitUnmatched, summarizePlan } from "./mangoSync.mjs";

const bookingRoom = (o) => ({ Project: "OLYMPUS", Building: "APOLLO", Floor: "1", Room: "A101", Type: "1 Bedroom", Price: 2000000, PriceTC: 2000000, Status: "Available", Customer: "", BookingID: "", ...o });
const mangoRow = (o) => ({ Project: "OLYMPUS", Building: "APOLLO", Floor: "1", Room: "101", Type: "1 Bedroom", Price: "2000000", Status: "Available", ...o });

describe("comparableCode / roomKey", () => {
  it("strips the building prefix so Mango and Booking codes match", () => {
    expect(comparableCode("A101")).toBe("101");
    expect(comparableCode("101")).toBe("101");
    expect(comparableCode("A215-216")).toBe("215-216");
    expect(comparableCode("L7")).toBe("7");
    expect(roomKey("OLYMPUS", "APOLLO", "A101")).toBe(roomKey("olympus", "apollo", "101"));
  });
});

describe("planRoomSync", () => {
  it("updates only what differs and leaves customer data alone", () => {
    const plan = planRoomSync(
      [mangoRow({ Price: "2626816.5", Status: "Booked" })],
      [bookingRoom({ Price: 2000000, PriceTC: 2000000, Status: "Available" })],
      { priceMode: "ratio", priceScope: "all" },
    );
    expect(plan.updates).toHaveLength(1);
    const u = plan.updates[0];
    expect(u.changed.price).toEqual({ from: 2000000, to: 2626817 }); // ปัดเป็นจำนวนเต็มบาท
    expect(u.changed.status).toEqual({ from: "Available", to: "Booked" });
    // โหมด ratio (ของเดิม): ห้องนี้ทุกโควตาเท่ากันอยู่แล้ว ราคาใหม่จึงเท่ากันทุกช่อง
    expect(u.row).toEqual({ Project: "OLYMPUS", Building: "APOLLO", Room: "A101", Price: 2626817, "Price TC": 2626817, "Price FQ": 2626817, "Price TQ": 2626817, Status: "Booked" });
    expect(plan.quotaPriceDrift).toEqual([]);
    expect(u.row.Customer).toBeUndefined();
    expect(plan.conflicts).toEqual([]);
  });
  it("counts identical rows as unchanged (price tolerance 1 baht)", () => {
    const plan = planRoomSync([mangoRow({ Price: "2000000.4" })], [bookingRoom()], { priceMode: "ratio" });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1 });
  });
  it("reports a conflict when Mango overwrites an active booking", () => {
    const plan = planRoomSync(
      [mangoRow({ Status: "Available" })],
      [bookingRoom({ Status: "Waiting Payment", Customer: "Somchai", BookingID: "BK1" })],
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.conflicts[0]).toMatchObject({ room: "A101", bookingStatus: "Waiting Payment", mangoStatus: "Available", customer: "Somchai", bookingId: "BK1" });
  });
  it("lists rooms missing on each side without creating anything", () => {
    const plan = planRoomSync(
      [mangoRow(), mangoRow({ Room: "999" })],
      [bookingRoom(), bookingRoom({ Room: "A777" }), { ...bookingRoom({ Project: "MARINA", Building: "MGB", Room: "1001" }) }],
    );
    expect(plan.missingInBooking).toEqual([{ project: "OLYMPUS", building: "APOLLO", room: "999", type: "1 Bedroom", price: "2000000", status: "Available" }]);
    expect(plan.missingInMango).toEqual([{ project: "OLYMPUS", building: "APOLLO", room: "A777", status: "Available" }]); // ไม่รวมโครงการที่ Mango ไม่มี
  });
  it("honours the field selection", () => {
    const rows = [mangoRow({ Price: "3000000", Status: "Booked", Type: "2 Bedroom", Floor: "9" })];
    const cur = [bookingRoom()];
    expect(planRoomSync(rows, cur, { fields: ["price"], priceMode: "ratio" }).updates[0].changed).toEqual({ price: { from: 2000000, to: 3000000 } });
    const statusOnly = planRoomSync(rows, cur, { fields: ["status"] }).updates[0];
    expect(Object.keys(statusOnly.changed)).toEqual(["status"]);
    expect(statusOnly.row.Price).toBeUndefined();
    const layout = planRoomSync(rows, cur, { fields: ["layout"] }).updates[0];
    expect(layout.changed).toEqual({ type: { from: "1 Bedroom", to: "2 Bedroom" }, floor: { from: "1", to: "9" } });
  });
  it("skips rows whose price is blank in Mango", () => {
    const plan = planRoomSync([mangoRow({ Price: "" })], [bookingRoom({ Price: 1234567, PriceTC: 1234567 })]);
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1 });
  });
});

describe("planRoomSync — stale customer data", () => {
  it("flags rooms that become Available while Booking still holds customer data", () => {
    const plan = planRoomSync(
      [{ Project: "OLYMPUS", Building: "APOLLO", Room: "102", Status: "Available", Price: "", Type: "", Floor: "" }],
      [{ Project: "OLYMPUS", Building: "APOLLO", Room: "A102", Status: "Booked", Customer: "Anan", Mobile: "0812345678", BookingID: "BK-9", PriceTC: 1, Type: "", Floor: "" }],
    );
    expect(plan.staleCustomer).toEqual([{ project: "OLYMPUS", building: "APOLLO", room: "A102", customer: "Anan", mobile: "0812345678", bookingId: "BK-9", wasStatus: "Booked" }]);
    expect(summarizePlan(plan)).toMatchObject({ update: 1, conflicts: 1, staleCustomer: 1 });
  });
  it("does not flag a room that had no customer data", () => {
    const plan = planRoomSync(
      [{ Project: "OLYMPUS", Building: "APOLLO", Room: "103", Status: "Available" }],
      [{ Project: "OLYMPUS", Building: "APOLLO", Room: "A103", Status: "Reserved", Customer: "", Mobile: "", BookingID: "" }],
    );
    expect(plan.staleCustomer).toEqual([]);
  });
});

describe("planRoomSync — quota prices (Mango has one price, Booking has TC/FQ/TQ)", () => {
  const mango = [{ Project: "Project LOVEIT", Building: "A", Room: "101", Price: "3000000", Status: "Available" }];
  const booking = [{ Project: "Project LOVEIT", Building: "A", Room: "A101", Status: "Available", Price: 2890000, PriceTC: 2890000, PriceFQ: 3121200, PriceTQ: 2890000 }];
  it("tc mode never touches FQ/TQ and reports the drift", () => {
    const plan = planRoomSync(mango, booking, { priceMode: "tc" });
    expect(plan.updates[0].row).toMatchObject({ Price: 3000000, "Price TC": 3000000 });
    expect(plan.updates[0].row["Price FQ"]).toBeUndefined();
    expect(plan.updates[0].row["Price TQ"]).toBeUndefined();
    expect(plan.quotaPriceDrift[0]).toMatchObject({ room: "A101", oldTC: 2890000, newTC: 3000000, keptFQ: 3121200, suggestedFQ: 3240000 });
  });
  it("ratio mode keeps the quota premium", () => {
    const plan = planRoomSync(mango, booking, { priceMode: "ratio" });
    expect(plan.updates[0].row).toMatchObject({ "Price TC": 3000000, "Price FQ": 3240000, "Price TQ": 3000000 });
    expect(plan.quotaPriceDrift).toEqual([]);
  });
  it("all mode writes one price everywhere", () => {
    const plan = planRoomSync(mango, booking, { priceMode: "all" });
    expect(plan.updates[0].row).toMatchObject({ "Price TC": 3000000, "Price FQ": 3000000, "Price TQ": 3000000 });
  });
  it("leaves equal quota prices equal", () => {
    const plan = planRoomSync(mango, [{ ...booking[0], PriceFQ: 2890000 }], { priceMode: "ratio" });
    expect(plan.updates[0].row).toMatchObject({ "Price TC": 3000000, "Price FQ": 3000000, "Price TQ": 3000000 });
    expect(plan.quotaPriceDrift).toEqual([]);
  });
});

describe("mapMangoStatus", () => {
  it("ว่างเท่านั้นคือว่าง", () => {
    expect(mapMangoStatus("0")).toBe("Available");
    for (const code of ["H", "B", "P", "C", "D", "T"]) expect(mapMangoStatus(code)).not.toBe("Available");
  });
  it("จองไว้แต่ยังไม่ได้เงิน = Reserved (2 พ.ย. 2026)", () => {
    for (const code of ["H", "B", "P"]) expect(mapMangoStatus(code)).toBe("Reserved");
  });
  it("ได้เงินหรือโอนแล้ว = Booked", () => {
    for (const code of ["C", "D", "T"]) expect(mapMangoStatus(code)).toBe("Booked");
  });
  it("Holding (ที่ผู้ดูแลระบบเรียกว่าฟรีโฮล) คือจองไว้ ยังไม่ได้เงิน", () => {
    for (const word of ["H", "Holding", "HOLD", "โฮลด์", "ฟรีโฮล", "ฟรีโฮลด์", "FREEHOLD"]) {
      expect(mapMangoStatus(word)).toBe("Reserved");
    }
  });
  it("แปลงสถานะที่เป็นข้อความได้ด้วย", () => {
    expect(mapMangoStatus("ว่าง")).toBe("Available");
    expect(mapMangoStatus("ใบจอง")).toBe("Reserved");
    expect(mapMangoStatus("จองล่วงหน้า")).toBe("Reserved");
    expect(mapMangoStatus("สัญญา")).toBe("Booked");
    expect(mapMangoStatus("ดาวน์")).toBe("Booked");
    expect(mapMangoStatus("โอน")).toBe("Booked");
  });
  it("Reserved ยังเป็นห้องที่จองไม่ได้ เหมือน Booked — ไม่ได้เปิดให้ขายซ้ำ", () => {
    for (const code of ["H", "B", "P", "C", "D", "T"]) {
      expect(ACTIVE_STATUSES).toContain(mapMangoStatus(code));
    }
  });
  it("ยกเลิกยังคืนห้องเป็นว่าง เพราะห้องกลับมาขายได้จริง", () => {
    expect(mapMangoStatus("ยกเลิก")).toBe("Available");
    expect(mapMangoStatus("CANCEL")).toBe("Available");
  });
  it("คืน null เมื่อไม่รู้จัก แทนที่จะเดา", () => {
    // คำที่ยังไม่ยืนยันความหมายต้องไม่ถูกเดา — ห้องนั้นคงสถานะเดิมไว้ แล้วสคริปต์รายงานให้ไปตรวจ
    expect(mapMangoStatus("รอตรวจรับ")).toBeNull();
    expect(mapMangoStatus("Z")).toBeNull();
    expect(mapMangoStatus("A")).toBeNull();   // status=A ใน URL เป็นค่ากรอง ไม่ใช่รหัสสถานะ
    expect(mapMangoStatus("")).toBeNull();
  });
});

describe("applyMapStatuses", () => {
  const index = {
    byBuildingCode: new Map([["APOLLO::101", "Holding"], ["APOLLO::102", "ดาวน์"], ["APOLLO::103", "รอตรวจรับ"]]),
    byCode: new Map([["777", "ว่าง"]]),
  };
  const rows = [
    { Project: "P", Building: "APOLLO", Room: "A101", Status: "Available" },
    { Project: "P", Building: "APOLLO", Room: "A102", Status: "Waiting Payment" },
    { Project: "P", Building: "APOLLO", Room: "A103", Status: "Available" },
    { Project: "P", Building: "CORSICA", Room: "C777", Status: "Booked" },
    { Project: "P", Building: "APOLLO", Room: "A999", Status: "Available" },
  ];
  it("ทับสถานะที่ชุดธุรกรรมให้ผิด — Holding ไม่กลายเป็นว่าง", () => {
    const out = applyMapStatuses(rows, index);
    expect(out.rows[0].Status).toBe("Reserved"); // Holding — จองไว้ ยังไม่ได้เงิน
    expect(out.rows[1].Status).toBe("Booked");   // ดาวน์ — ได้เงินแล้ว
  });
  it("สถานะที่ไม่รู้จักถูกล้างทิ้งเพื่อไม่ให้ซิงก์ และถูกรายงาน", () => {
    const out = applyMapStatuses(rows, index);
    expect(out.rows[2].Status).toBe("");
    expect(out.unknownStatuses).toEqual({ "รอตรวจรับ": 1 });
    expect(out.skipped).toHaveLength(1);
  });
  it("จับคู่ด้วยรหัสห้องที่ไม่ซ้ำได้เมื่อชื่ออาคารไม่ตรง", () => {
    const out = applyMapStatuses(rows, index);
    expect(out.rows[3].Status).toBe("Available");
  });
  it("ห้องที่ไม่มีใน mapdata คงสถานะเดิมไว้", () => {
    const out = applyMapStatuses(rows, index);
    expect(out.rows[4].Status).toBe("Available");
    expect(out.unmatched).toBe(1);
    expect(out.matched).toBe(4);
  });
  it("แถวที่ถูกล้างสถานะจะไม่ถูก planRoomSync ซิงก์สถานะ", () => {
    const out = applyMapStatuses(rows, index);
    const plan = planRoomSync([out.rows[2]], [
      { Project: "P", Building: "APOLLO", Room: "A103", Status: "Booked", Type: "", Floor: "", PriceTC: "" },
    ], { fields: ["status"] });
    expect(plan.updates).toHaveLength(0);
    expect(plan.unchanged).toBe(1);
  });
});

describe("ซิงก์พื้นที่", () => {
  const index = {
    byBuildingCode: new Map([["A::101", "0"], ["A::102", "0"]]),
    byCode: new Map(),
    sizeByBuildingCode: new Map([["A::101", 26.5], ["A::102", 30]]),
    sizeByCode: new Map(),
  };
  const mangoRows = [
    { Project: "P", Building: "A", Room: "A101", Status: "Available" },
    { Project: "P", Building: "A", Room: "A102", Status: "Available" },
  ];
  const booking = [
    { Project: "P", Building: "A", Room: "A101", Status: "Available", Size: "25", SizeValue: 25 },
    { Project: "P", Building: "A", Room: "A102", Status: "Available", Size: "30", SizeValue: 30 },
  ];
  it("ติดพื้นที่จาก mapdata มากับแถว", () => {
    const out = applyMapStatuses(mangoRows, index);
    expect(out.rows[0].Size).toBe(26.5);
    expect(out.sizeFilled).toBe(2);
  });
  it("อัปเดตเฉพาะห้องที่พื้นที่ต่างจริง", () => {
    const plan = planRoomSync(applyMapStatuses(mangoRows, index).rows, booking, { fields: ["size"] });
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0].room).toBe("A101");
    expect(plan.updates[0].changed.size).toEqual({ from: 25, to: 26.5 });
    expect(plan.updates[0].row.Size).toBe("26.5");
    expect(plan.unchanged).toBe(1);
  });
  it("ต่างกันไม่ถึง 0.01 ตร.ม. ถือว่าเท่ากัน", () => {
    const idx = { byBuildingCode: new Map([["A::101", "0"]]), byCode: new Map(), sizeByBuildingCode: new Map([["A::101", 25.004]]), sizeByCode: new Map() };
    const plan = planRoomSync(applyMapStatuses([mangoRows[0]], idx).rows, [booking[0]], { fields: ["size"] });
    expect(plan.updates).toHaveLength(0);
  });
  it("ไม่มีพื้นที่ใน Mango ก็ไม่แตะของเดิม", () => {
    const idx = { byBuildingCode: new Map([["A::101", "0"]]), byCode: new Map(), sizeByBuildingCode: new Map(), sizeByCode: new Map() };
    const plan = planRoomSync(applyMapStatuses([mangoRows[0]], idx).rows, [booking[0]], { fields: ["size"] });
    expect(plan.updates).toHaveLength(0);
  });
  it("ไม่เลือก size ใน FIELDS ก็ไม่เขียนพื้นที่", () => {
    const plan = planRoomSync(applyMapStatuses(mangoRows, index).rows, booking, { fields: ["status"] });
    expect(plan.updates).toHaveLength(0);
  });
});

describe("จับคู่ชื่ออาคารที่สะกดต่างกันระหว่าง mapdata กับชุดธุรกรรม", () => {
  it("ชื่อเหมือนกันหลังตัดอักขระพิเศษถือว่าตรง", () => {
    expect(buildingMatches("BUILDING A", "BUILDINGA")).toBe(true);
    expect(buildingMatches("delos", "DELOS")).toBe(true);
    expect(buildingMatches("APOLLO", "APOLLO")).toBe(true);
  });

  it("ชื่อหนึ่งเป็นคำขึ้นต้นของอีกชื่อถือว่าตรง — เคสจริง BARCELON / BARCELONA", () => {
    expect(buildingMatches("BARCELON", "BARCELONA")).toBe(true);
    expect(buildingMatches("BARCELONA", "BARCELON")).toBe(true);
  });

  it("ชื่อสั้นกว่า 4 ตัวอักษรไม่ใช้กติกาคำขึ้นต้น เพราะเสี่ยงจับผิดตึก", () => {
    expect(buildingMatches("A", "APOLLO")).toBe(false);
    expect(buildingMatches("B", "BARCELONA")).toBe(false);
    expect(buildingMatches("ED", "EDEN")).toBe(false);
  });

  it("ตึกคนละชื่อต้องไม่ตรงกัน", () => {
    expect(buildingMatches("APOLLO", "BARCELONA")).toBe(false);
    expect(buildingMatches("DELOS", "EDEN")).toBe(false);
    expect(buildingMatches("", "APOLLO")).toBe(false);
  });

  it("ชื่อตึกสั้นอย่าง A / B เทียบกับชื่อเต็มได้ — เคสจริง LOVEIT", () => {
    expect(buildingMatches("A", "BUILDING A")).toBe(true);
    expect(buildingMatches("BUILDING B", "B")).toBe(true);
    expect(buildingMatches("A", "LOVEIT A")).toBe(true);
    expect(buildingMatches("A", "TOWER A")).toBe(true);
  });

  it("ชื่อตึกสั้นต้องเป็นคำสุดท้ายเต็มคำ ไม่ใช่แค่ตัวอักษรท้าย", () => {
    expect(buildingMatches("A", "DELTA")).toBe(false);      // ลงท้ายด้วย A แต่ไม่ใช่คนละคำ
    expect(buildingMatches("B", "BUILDING A")).toBe(false);
    expect(buildingMatches("A", "BUILDING A2")).toBe(false);
  });

  it("ชื่อตึก A กับ B ต้องแยกกันได้เมื่อ mapdata มีทั้งคู่", () => {
    const known = ["BUILDING A", "BUILDING B"];
    expect(resolveBuildingName("A", known)).toBe("BUILDING A");
    expect(resolveBuildingName("B", known)).toBe("BUILDING B");
  });

  it("ถ้ามีชื่อที่ตรงเป๊ะให้ใช้ชื่อนั้น ไม่ถือว่ากำกวมกับชื่อที่ตรงหลวม ๆ", () => {
    expect(resolveBuildingName("A", ["A", "BUILDING A"])).toBe("A");
    expect(resolveBuildingName("BARCELONA", ["BARCELONA", "BARCELON"])).toBe("BARCELONA");
  });

  it("ถ้าตรงกับหลายตึกถือว่ากำกวม ไม่เดา", () => {
    expect(resolveBuildingName("BARCELON", ["BARCELONA", "APOLLO"])).toBe("BARCELONA");
    expect(resolveBuildingName("BARCELON", ["BARCELONA", "BARCELON 2"])).toBeNull();
    expect(resolveBuildingName("ZZZ", ["APOLLO"])).toBeNull();
  });

  it("applyMapStatuses จับคู่ห้องได้แม้ชื่ออาคารสะกดต่างกัน", () => {
    const mangoRows = [
      { Project: "OLYMPUS CITY GARDEN", Building: "BARCELON", Room: "101", Status: "Available" },
      { Project: "OLYMPUS CITY GARDEN", Building: "APOLLO", Room: "101", Status: "Available" },
    ];
    const index = {
      // mapdata สะกด BARCELONA และบอกว่าห้องนี้เป็น Holding
      byBuildingCode: new Map([["BARCELONA::101", "H"], ["APOLLO::101", "0"]]),
      byCode: new Map(),
      sizeByBuildingCode: new Map([["BARCELONA::101", 35]]),
      sizeByCode: new Map(),
      buildings: ["BARCELONA", "APOLLO"],
    };
    const r = applyMapStatuses(mangoRows, index);
    expect(r.matched).toBe(2);
    expect(r.unmatched).toBe(0);
    expect(r.rows[0].Status).toBe("Reserved");   // H → จองไว้ ไม่ใช่ว่าง
    expect(r.rows[0].Size).toBe(35);             // ได้พื้นที่จาก mapdata ด้วย
    expect(r.rows[1].Status).toBe("Available");  // ตึกอื่นไม่ถูกกระทบ
  });

  it("applyMapStatuses จับคู่ตึกชื่อสั้น A/B กับชื่อเต็มใน mapdata ได้", () => {
    const mangoRows = [
      { Project: "LOVEIT", Building: "A", Room: "201", Status: "Available" },
      { Project: "LOVEIT", Building: "B", Room: "301", Status: "Available" },
    ];
    const index = {
      byBuildingCode: new Map([["BUILDING A::201", "H"], ["BUILDING B::301", "0"]]),
      byCode: new Map(),
      sizeByBuildingCode: new Map(),
      sizeByCode: new Map(),
      buildings: ["BUILDING A", "BUILDING B"],
    };
    const r = applyMapStatuses(mangoRows, index);
    expect(r.matched).toBe(2);
    expect(r.unmatched).toBe(0);
    expect(r.rows[0].Status).toBe("Reserved");
    expect(r.rows[1].Status).toBe("Available");
  });

  it("ไม่มีชื่ออาคารที่เทียบได้ก็ยังนับเป็น unmatched ตามเดิม", () => {
    const r = applyMapStatuses(
      [{ Project: "X", Building: "ZZZZ", Room: "101", Status: "Available" }],
      { byBuildingCode: new Map([["APOLLO::101", "H"]]), byCode: new Map(), sizeByBuildingCode: new Map(), sizeByCode: new Map(), buildings: ["APOLLO"] },
    );
    expect(r.unmatched).toBe(1);
    expect(r.rows[0].Status).toBe("Available");
  });
});

describe("แยกล็อบบี้ออกจากรายงานช่องว่างข้อมูล", () => {
  it("รู้จักประเภทที่ไม่ใช่ยูนิตขาย โดยไม่สนตัวพิมพ์และช่องว่าง", () => {
    expect(isNonSellableType("Lobby")).toBe(true);
    expect(isNonSellableType("lobby")).toBe(true);
    expect(isNonSellableType(" LOBBY ")).toBe(true);
    expect(isNonSellableType("Robby")).toBe(true);   // สะกดผิดที่ใช้กันอยู่ในระบบ
    expect(isNonSellableType("Studio")).toBe(false);
    expect(isNonSellableType("")).toBe(false);
    expect(isNonSellableType(undefined)).toBe(false);
  });

  it("ประเภทที่มีคำว่า lobby ปนอยู่ ยังเป็นยูนิตขาย — เทียบเต็มคำเท่านั้น", () => {
    expect(isNonSellableType("Studio Lobby View")).toBe(false);
    expect(isNonSellableType("Lobby Suite")).toBe(false);
  });

  it("เคสจริง LOVEIT — 21 ห้องที่ mapdata ไม่มี เป็นล็อบบี้ทั้งหมด ไม่ใช่ช่องว่างข้อมูล", () => {
    const codes = ["104", "105", "106", "107", "108", "109", "207", "208", "209"];
    // ฝั่ง Booking เก็บเลขห้องมี prefix ตึก (A104) ส่วนฝั่ง Mango ไม่มี (104) — roomKey ตัด prefix ให้ตรงกัน
    const bookingRooms = codes.map((c) => ({ Project: "Project LOVEIT", Building: "A", Room: `A${c}`, Type: "Lobby" }));
    bookingRooms.push({ Project: "Project LOVEIT", Building: "A", Room: "A301", Type: "Studio" });
    const unmatched = codes.map((c) => ({ project: "Project LOVEIT", building: "A", room: c, statusFromTransactions: "Available" }));

    const { sellable, lobby } = splitUnmatched(unmatched, bookingRooms);
    expect(lobby).toHaveLength(9);
    expect(sellable).toHaveLength(0);
  });

  it("ยูนิตขายได้ที่หายจากแปลนยังถูกรายงาน ไม่ถูกกลบไปกับล็อบบี้", () => {
    const bookingRooms = [
      { Project: "Project LOVEIT", Building: "B", Room: "B116", Type: "Lobby" },
      { Project: "Project LOVEIT", Building: "B", Room: "B1203", Type: "Studio" },
    ];
    const unmatched = [
      { project: "Project LOVEIT", building: "B", room: "116", statusFromTransactions: "Available" },
      { project: "Project LOVEIT", building: "B", room: "1203", statusFromTransactions: "Available" },
    ];
    const { sellable, lobby } = splitUnmatched(unmatched, bookingRooms);
    expect(lobby.map((u) => u.room)).toEqual(["116"]);
    expect(sellable.map((u) => u.room)).toEqual(["1203"]);
  });

  it("ห้องที่ไม่รู้จักฝั่ง Booking ถือเป็นยูนิตขาย — ไม่เงียบเพราะหา Type ไม่เจอ", () => {
    const { sellable, lobby } = splitUnmatched(
      [{ project: "X", building: "Z", room: "999", statusFromTransactions: "Available" }],
      [],
    );
    expect(sellable).toHaveLength(1);
    expect(lobby).toHaveLength(0);
  });

  it("ไม่มีห้องค้างก็คืนรายการว่าง ไม่ throw", () => {
    expect(splitUnmatched([], [])).toEqual({ sellable: [], lobby: [] });
    expect(splitUnmatched(undefined, undefined)).toEqual({ sellable: [], lobby: [] });
  });
});

describe("ห้องที่ถูกปิดไว้ไม่รับค่าจาก Mango", () => {
  /**
   * Marina มีห้องที่ถูกกลืนไปกับห้องรวมแล้ว ปิดไว้ด้วยหมายเหตุ NO ACTIVE
   * ฝั่ง Mango ยังมีแถวของห้องพวกนี้ และบางแถวบอกว่า "ว่าง" เพราะยอดขายไปอยู่ที่ห้องรวม
   * dry run จริง (2 พ.ย. 2026) จับได้ว่า "907 NO ACTICE" จะถูกเปลี่ยน Booked → Available
   */
  const mango = (Room, Status) => ({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room, Status, Price: "", Size: "" });
  const booking = (Room, Status, over = {}) => ({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room, Status, Note: "", PriceTC: 0, ...over });

  it("ไม่เปิดห้องที่ปิดไว้กลับมาขาย ไม่ว่า Mango จะบอกว่าอะไร", () => {
    for (const note of ["NO ACTIVE", "รวมเข้ากับห้อง 2024-2025 ตาม Mango | NO ACTIVE", "BLOCKED", "MAINTENANCE"]) {
      const plan = planRoomSync([mango("2025", "Available")], [booking("2025", "Reserved", { Note: note })], { fields: ["status"] });
      expect(plan.updates, note).toEqual([]);
      expect(plan.skippedInactive, note).toHaveLength(1);
      expect(plan.skippedInactive[0]).toMatchObject({ room: "2025", status: "Reserved", mangoStatus: "Available" });
    }
  });

  it("เครื่องหมายในรหัสห้องก็กันได้ แม้หมายเหตุว่าง — เคสจริงที่ dry run จับได้", () => {
    const plan = planRoomSync([mango("907 NO ACTICE", "Available")], [booking("907 NO ACTICE", "Booked")], { fields: ["status"] });
    expect(plan.updates).toEqual([]);
    expect(plan.skippedInactive).toHaveLength(1);
  });

  it("ห้องที่ปิดไว้ไม่ไปโผล่ในรายการ \"มีแต่ใน Booking\" ด้วย", () => {
    const plan = planRoomSync([mango("2025", "Available")], [booking("2025", "Reserved", { Note: "NO ACTIVE" })], { fields: ["status"] });
    expect(plan.missingInMango).toEqual([]);
  });

  it("เงื่อนไขการขายในหมายเหตุไม่ใช่สถานะห้อง — ต้องซิงก์ตามปกติ", () => {
    // OLYMPUS มี 38 ห้องที่หมายเหตุเขียนว่า "Free 1 year Maintenance fee" (2 พ.ย. 2026)
    // เกณฑ์เดิมจับคำที่ไหนก็ได้ในข้อความ ห้องพวกนี้จึงถูกกันไม่ให้ซิงก์ทั้งหมด
    const notes = [
      "- Rental Guarantee 7% for 2 Years - 5 year book keeping free. - Free 1 year Maintenance fee.",
      "Free 1 year maintenance",
      "Maintenance fee 1 Year",
      "- 5 year book keeping free. - No Assignment fee. - No need to show TT3.",
      "Free Maintenance fee 3 years, Free Electric meter fee, transfer fee 0.01%",
    ];
    for (const note of notes) {
      const plan = planRoomSync([mango("A101", "Reserved")], [booking("A101", "Booked", { Note: note })], { fields: ["status"] });
      expect(plan.skippedInactive, note.slice(0, 40)).toEqual([]);
      expect(plan.updates, note.slice(0, 40)).toHaveLength(1);
    }
  });

  it("คำสถานะที่อยู่ต้นแท็กยังกันได้เหมือนเดิม", () => {
    for (const note of ["NO ACTIVE", "ห้องมุม | NO ACTIVE", "BLOCKED - under renovation", "MAINTENANCE"]) {
      const plan = planRoomSync([mango("A101", "Available")], [booking("A101", "Booked", { Note: note })], { fields: ["status"] });
      expect(plan.skippedInactive, note).toHaveLength(1);
    }
  });

  it("ห้องปกติยังซิงก์ตามเดิม และคำว่า NO ACTION ไม่ถือว่าปิด", () => {
    const plan = planRoomSync(
      [mango("2026", "Available"), mango("2027", "Booked")],
      [booking("2026", "Booked"), booking("2027", "Available", { Note: "NO ACTION REQUIRED" })],
      { fields: ["status"] },
    );
    expect(plan.skippedInactive).toEqual([]);
    expect(plan.updates.map((u) => u.room).sort()).toEqual(["2026", "2027"]);
  });
});


describe("planRoomSync — โหมด quota (ค่าเริ่มต้น): asking_price2 → TC/TQ · asking_price → FQ", () => {
  /**
   * ตัวเลขจริงของ LOVEIT A101 จากไฟล์ Project Unit Price ของ Mango (17 พ.ย. 2026)
   *   asking_price 2,972,580 (FQ) · asking_price2 2,651,220 (TC/TQ)
   * ห้องตัวอย่างฝั่ง Booking ตั้งให้ TC/TQ ล้าหลัง (2,600,000) และ FQ เป็นสูตรเก่า TC × 1.08
   */
  const mango = (over = {}) => ({ Project: "Project LOVEIT", Building: "A", Room: "101", Price: "2972580", ThaiPrice: "2651220", Status: "Available", ...over });
  const booking = (over = {}) => ({ Project: "Project LOVEIT", Building: "A", Room: "A101", Status: "Available", Price: 2600000, PriceTC: 2600000, PriceFQ: 2808000, PriceTQ: 2600000, ...over });

  it("เป็นค่าเริ่มต้น และเขียนแต่ละโควตาจากคอลัมน์ที่ถูกต้อง", () => {
    const plan = planRoomSync([mango()], [booking()], { fields: ["price"] });
    expect(plan.priceMode).toBe("quota");
    const u = plan.updates[0];
    expect(u.changed).toEqual({
      price: { from: 2600000, to: 2651220 },
      priceTQ: { from: 2600000, to: 2651220 },
      priceFQ: { from: 2808000, to: 2972580 },
    });
    expect(u.row).toEqual({ Project: "Project LOVEIT", Building: "A", Room: "A101", Price: 2651220, "Price TC": 2651220, "Price TQ": 2651220, "Price FQ": 2972580 });
  });

  it("ราคาตรงกันทั้งสามโควตาแล้ว → ไม่ต้องแก้", () => {
    const plan = planRoomSync([mango()], [booking({ Price: 2651220, PriceTC: 2651220, PriceTQ: 2651220, PriceFQ: 2972580 })], { fields: ["price"] });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1 });
  });

  it("ต่างเฉพาะ FQ → ยังส่งราคาหลักกับ TC ไปด้วย ไม่งั้นตัวนำเข้าจะตั้งราคาหลักเป็นราคาต่างชาติ", () => {
    const plan = planRoomSync([mango()], [booking({ Price: 2651220, PriceTC: 2651220, PriceTQ: 2651220 })], { fields: ["price"] });
    const u = plan.updates[0];
    expect(Object.keys(u.changed)).toEqual(["priceFQ"]);
    expect(u.row).toEqual({ Project: "Project LOVEIT", Building: "A", Room: "A101", Price: 2651220, "Price TC": 2651220, "Price FQ": 2972580 });
  });

  it("Mango ไม่มี asking_price2 → ไม่เอาราคาต่างชาติไปลงช่องไทย และรายงานไว้", () => {
    const plan = planRoomSync([mango({ ThaiPrice: "" })], [booking()], { fields: ["price"] });
    const u = plan.updates[0];
    expect(u.changed.price).toBeUndefined();
    expect(u.changed.priceTQ).toBeUndefined();
    expect(u.changed.priceFQ).toEqual({ from: 2808000, to: 2972580 });
    expect(u.row["Price TC"]).toBe(2600000);   // ค่าเดิม ส่งไปเพื่อคงราคาหลักไว้
    expect(u.row["Price TQ"]).toBeUndefined();
    expect(plan.missingThaiPrice).toEqual([{ project: "Project LOVEIT", building: "A", room: "A101", askingPrice: 2972580 }]);
  });

  it("Mango ไม่มีราคาเลย → ไม่แตะ", () => {
    const plan = planRoomSync([mango({ Price: "", ThaiPrice: "" })], [booking()], { fields: ["price"] });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1, missingThaiPrice: 0 });
  });

  it("ปัดทศนิยมเป็นจำนวนเต็มบาท และต่างไม่ถึง 1 บาทถือว่าเท่า", () => {
    const plan = planRoomSync([mango({ Price: "2972580.4", ThaiPrice: "2651220.38" })], [booking({ Price: 2651220, PriceTC: 2651220, PriceTQ: 2651220, PriceFQ: 2972580 })], { fields: ["price"] });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1 });
  });

  it("ราคาต่างชาติต่ำกว่าราคาไทย → ทำตามกติกาแต่รายงานไว้ให้ตรวจ", () => {
    // ตัวเลขจริง LOVEIT A318: asking_price 3,090,000 · asking_price2 3,214,800
    const plan = planRoomSync([mango({ Room: "318", Price: "3090000", ThaiPrice: "3214800" })], [booking({ Room: "A318" })], { fields: ["price"] });
    expect(plan.updates[0].row).toMatchObject({ "Price TC": 3214800, "Price FQ": 3090000 });
    expect(plan.foreignBelowThai).toEqual([{ project: "Project LOVEIT", building: "A", room: "A318", thaiPrice: 3214800, foreignPrice: 3090000 }]);
    expect(planRoomSync([mango()], [booking()], { fields: ["price"] }).foreignBelowThai).toEqual([]);
  });

  it("ไม่เลือกฟิลด์ราคา → ไม่แตะราคาเลย", () => {
    const plan = planRoomSync([mango()], [booking()], { fields: ["status"] });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1 });
  });
});


describe("planRoomSync — ราคาเขียนเฉพาะห้องว่าง (priceScope ค่าเริ่มต้น available)", () => {
  /** ตัวเลขจริง LOVEIT: A304 ขายแล้ว เว็บ 2,704,000 Mango 2,410,200 · C709 ยังว่าง เว็บ 3,060,200 Mango 2,618,200 */
  const mango = (o = {}) => ({ Project: "Project LOVEIT", Building: "A", Room: "304", Price: "2785120", ThaiPrice: "2410200", Status: "Booked", ...o });
  const booking = (o = {}) => ({ Project: "Project LOVEIT", Building: "A", Room: "A304", Status: "Booked", Price: 2704000, PriceTC: 2704000, PriceTQ: 2704000, PriceFQ: 2785120, ...o });

  it("ห้องที่ขายแล้ว ราคาต่างก็ไม่เขียน แต่เก็บส่วนต่างไว้ในรายงาน", () => {
    const plan = planRoomSync([mango()], [booking()], { fields: ["price"] });
    expect(plan.priceScope).toBe("available");
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1, priceSkippedNotAvailable: 1 });
    expect(plan.priceSkippedNotAvailable).toEqual([{
      project: "Project LOVEIT", building: "A", room: "A304", status: "Booked",
      changed: { price: { from: 2704000, to: 2410200 }, priceTQ: { from: 2704000, to: 2410200 } },
    }]);
  });

  it("ห้องจอง/กันไว้/รอชำระเงิน ก็ไม่เขียนเหมือนกัน", () => {
    for (const Status of ["Reserved", "Waiting Payment", "Booked"]) {
      const plan = planRoomSync([mango({ Status })], [booking({ Status })], { fields: ["price"] });
      expect(plan.updates, Status).toEqual([]);
      expect(plan.priceSkippedNotAvailable[0].status).toBe(Status);
    }
  });

  it("ห้องว่างเขียนตามปกติ", () => {
    const plan = planRoomSync(
      [mango({ Building: "C", Room: "709", ThaiPrice: "2618200", Price: "3151490", Status: "Available" })],
      [booking({ Building: "C", Room: "C709", Status: "Available", Price: 3060200, PriceTC: 3060200, PriceTQ: 3060200, PriceFQ: 3151490 })],
      { fields: ["price"] },
    );
    expect(plan.updates[0].row).toEqual({ Project: "Project LOVEIT", Building: "C", Room: "C709", Price: 2618200, "Price TC": 2618200, "Price TQ": 2618200 });
    expect(plan.priceSkippedNotAvailable).toEqual([]);
  });

  it("ราคาตรงอยู่แล้วไม่ถือว่าถูกข้าม", () => {
    const plan = planRoomSync([mango()], [booking({ Price: 2410200, PriceTC: 2410200, PriceTQ: 2410200 })], { fields: ["price"] });
    expect(summarizePlan(plan)).toMatchObject({ update: 0, unchanged: 1, priceSkippedNotAvailable: 0 });
  });

  it("ซิงก์สถานะพร้อมราคา: ดูสถานะหลังซิงก์ — ห้องที่ Mango ปล่อยกลับมาว่างได้ราคาใหม่ ห้องที่เพิ่งขายไม่ได้", () => {
    const freed = planRoomSync([mango({ Status: "Available" })], [booking({ Status: "Booked" })], { fields: ["status", "price"] });
    expect(freed.updates[0].row).toMatchObject({ Status: "Available", "Price TC": 2410200, "Price TQ": 2410200 });
    expect(freed.priceSkippedNotAvailable).toEqual([]);

    const sold = planRoomSync([mango({ Status: "Booked" })], [booking({ Status: "Available" })], { fields: ["status", "price"] });
    expect(sold.updates[0].changed).toEqual({ status: { from: "Available", to: "Booked" } });
    expect(sold.updates[0].row).toEqual({ Project: "Project LOVEIT", Building: "A", Room: "A304", Status: "Booked" });
    expect(sold.priceSkippedNotAvailable).toHaveLength(1);
  });

  it("ซิงก์ราคาอย่างเดียว: ใช้สถานะฝั่ง Booking ไม่ใช่ของ Mango", () => {
    const plan = planRoomSync([mango({ Status: "Available" })], [booking({ Status: "Booked" })], { fields: ["price"] });
    expect(plan.updates).toEqual([]);
    expect(plan.priceSkippedNotAvailable[0].status).toBe("Booked");
  });

  it("ห้องที่ข้ามไม่ขึ้นคำเตือนราคา (ไม่มีราคาไทย / ราคาต่างชาติต่ำกว่าราคาไทย) เพราะไม่ได้จะเขียน", () => {
    const plan = planRoomSync(
      [mango({ Room: "318", Price: "3090000", ThaiPrice: "3214800" }), mango({ Room: "305", ThaiPrice: "" })],
      [booking({ Room: "A318", Price: 3572000, PriceTC: 3572000, PriceTQ: 3572000, PriceFQ: 3090000 }), booking({ Room: "A305", PriceFQ: 1 })],
      { fields: ["price"] },
    );
    expect(plan.foreignBelowThai).toEqual([]);
    expect(plan.missingThaiPrice).toEqual([]);
    expect(plan.priceSkippedNotAvailable.map((r) => r.room)).toEqual(["A318", "A305"]);
  });

  it("priceScope all = แบบเดิม เขียนทุกห้อง · ใช้กับโหมดราคาเดิมได้ด้วย", () => {
    const all = planRoomSync([mango()], [booking()], { fields: ["price"], priceScope: "all" });
    expect(all.updates[0].row).toMatchObject({ "Price TC": 2410200, "Price TQ": 2410200 });
    const legacy = planRoomSync([mango()], [booking()], { fields: ["price"], priceMode: "ratio" });
    expect(legacy.updates).toEqual([]);
    expect(legacy.priceSkippedNotAvailable).toHaveLength(1);
  });

  it("ไม่กระทบการซิงก์สถานะและขนาดของห้องที่ขายแล้ว", () => {
    const plan = planRoomSync([mango({ Status: "Reserved", Size: "27" })], [booking({ SizeValue: 26 })], { fields: ["status", "size", "price"] });
    expect(plan.updates[0].row).toEqual({ Project: "Project LOVEIT", Building: "A", Room: "A304", Status: "Reserved", Size: "27" });
  });
});

describe("formatOneSidedRooms", () => {
  it("แยกกลุ่มตามโครงการ/อาคาร เรียงเลขห้องตามตัวเลข และแสดงสถานะ", () => {
    const lines = formatOneSidedRooms([
      { project: "OLYMPUS", building: "APOLLO", room: "A101", status: "Available" },
      { project: "OLYMPUS", building: "APOLLO", room: "A99", status: "Booked" },
      { project: "Project LOVEIT", building: "", room: "L7" },
    ]);
    expect(lines).toEqual(["OLYMPUS/APOLLO (2): A99 [Booked], A101 [Available]", "Project LOVEIT/? (1): L7"]);
  });

  it("ตัดตามจำนวนสูงสุดและบอกว่าเหลือกี่ห้อง ไม่พิมพ์ข้อมูลลูกค้า", () => {
    const list = Array.from({ length: 5 }, (_, i) => ({ project: "P", building: "A", room: String(100 + i), customer: "ห้ามโผล่" }));
    const lines = formatOneSidedRooms(list, 3);
    expect(lines[0]).toBe("P/A (5): 100, 101, 102 …");
    expect(lines[1]).toContain("เหลืออีก 2 ห้อง");
    expect(lines.join("\n")).not.toContain("ห้ามโผล่");
  });

  it("รายการว่างได้ผลว่าง", () => {
    expect(formatOneSidedRooms([])).toEqual([]);
    expect(formatOneSidedRooms(undefined)).toEqual([]);
  });
});
