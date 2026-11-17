import { describe, expect, it } from "vitest";
import { INACTIVE_NOTE } from "../../server/lib/rooms";
import { ACTIVE_STATUSES } from "./mangoSync.mjs";
import {
  CLOSED_NOTE, CLOSED_STATUS, SELLABLE_STATUSES, appendNote, codeMarkedInactive, hasCustomerData,
  holdsBooking, isMergedCode, mergedParts, patchOperations, planBuildingRenames, planMergedUnits,
  MERGEABLE_FIELDS, codePrefix, isClosedRoom, planOrphanClosures, quotaPrices, saleFingerprint, sizePriceBody, summarizeMergePlan,
} from "./mangoMerge.mjs";

/** ห้องฝั่ง Booking แบบย่อ — ใส่เฉพาะช่องที่แผนใช้ */
const room = (over = {}) => ({
  id: `id-${over.Room ?? "x"}`, version: 1,
  Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Floor: "20",
  Room: "2024", Status: "Available", Size: "35", SizeValue: 35,
  Price: 3000000, PriceTC: 3000000, PriceFQ: 3240000, PriceTQ: 3000000,
  Type: "1 Bedroom", Note: "", Customer: "", Mobile: "", BookingID: "",
  ...over,
});
/** แถวฝั่ง Mango หลังผ่าน mangoRowsToBooking() + applyMapStatuses() */
const mango = (over = {}) => ({
  Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Floor: "20",
  Room: "2024-2025", Type: "2 Bedroom", Price: 7000000, Size: 72, Status: "Booked",
  ...over,
});

describe("mergedParts", () => {
  it("แยกรหัสห้องรวมเป็นเลขห้องย่อย", () => {
    expect(mergedParts("2024-2025")).toEqual(["2024", "2025"]);
    expect(mergedParts("4501-4502-4503")).toEqual(["4501", "4502", "4503"]);
    expect(mergedParts("A4501-4502-4503")).toEqual(["4501", "4502", "4503"]);
    expect(mergedParts(" 622 - 623 ")).toEqual(["622", "623"]);
  });
  it("ห้องเดี่ยวคืนตัวเดียว", () => {
    expect(mergedParts("1706")).toEqual(["1706"]);
    expect(mergedParts("A1706")).toEqual(["1706"]);
    expect(mergedParts("")).toEqual([]);
    expect(isMergedCode("1706")).toBe(false);
    expect(isMergedCode("2024-2025")).toBe(true);
  });
  it("ขีดที่ไม่ได้คั่นเลขห้องไม่ใช่ห้องรวม", () => {
    // "B-12" เป็นรูปแบบเลขห้อง ไม่ใช่สองห้องรวมกัน — เดาผิดแล้วจะไปปิดห้องที่ไม่มีอยู่
    expect(isMergedCode("B-12")).toBe(false);
    expect(isMergedCode("12-A")).toBe(false);
    // เลขซ้ำกันเองก็ไม่ใช่ห้องรวม
    expect(isMergedCode("2024-2024")).toBe(false);
  });
});

describe("การ \"ปิด\" ห้องที่ถูกกลืน", () => {
  it("สถานะที่ใช้ปิดต้องไม่ใช่สถานะที่กดจองได้", () => {
    // หน้าจองให้กดเลือกได้เฉพาะ Available กับ Waiting Payment (src/App.tsx)
    expect(["Available", "Waiting Payment"]).not.toContain(CLOSED_STATUS);
    expect(ACTIVE_STATUSES).toContain(CLOSED_STATUS);
  });
  it("คำในหมายเหตุต้องตรงกับที่เซิร์ฟเวอร์ใช้ตัดสินว่าห้องปิด", () => {
    // ถ้าคำไม่ตรง unifiedStatus() จะไม่คืน NO_ACTIVE แล้วรายงานจะนับห้องนี้เป็น "จอง"
    expect(CLOSED_NOTE).toBe(INACTIVE_NOTE);
  });
});

describe("appendNote", () => {
  it("เติมต่อท้ายและไม่ซ้ำ", () => {
    expect(appendNote("", "NO ACTIVE")).toBe("NO ACTIVE");
    expect(appendNote("ห้องมุม", "NO ACTIVE")).toBe("ห้องมุม | NO ACTIVE");
    expect(appendNote("ห้องมุม | NO ACTIVE", "NO ACTIVE")).toBe("ห้องมุม | NO ACTIVE");
    expect(appendNote("no active", "NO ACTIVE")).toBe("no active");
  });
  it("ไม่เกินความยาวที่ API รับ (2000 ตัวอักษร)", () => {
    const long = "ก".repeat(1995);
    expect(appendNote(long, "NO ACTIVE")).toBe(long);
  });
});

describe("holdsBooking", () => {
  it("ดูทั้งสถานะและข้อมูลลูกค้า", () => {
    expect(holdsBooking(room({ Status: "Available" }))).toBe(false);
    expect(holdsBooking(room({ Status: "Booked" }))).toBe(true);
    expect(holdsBooking(room({ Status: "Reserved" }))).toBe(true);
    expect(holdsBooking(room({ Status: "Available", BookingID: "BK-1" }))).toBe(true);
    expect(holdsBooking(room({ Status: "Available", Customer: "คุณเอ" }))).toBe(true);
  });
});

describe("quotaPrices", () => {
  it("ratio คงส่วนต่างโควตาเดิมไว้", () => {
    // FQ เดิมสูงกว่า TC 8% → FQ ใหม่ต้องยังสูงกว่า TC ใหม่ 8%
    const p = quotaPrices(room(), 7000000, "ratio");
    expect(p).toEqual({ PriceTC: 7000000, PriceFQ: 7560000, PriceTQ: 7000000 });
  });
  it("all เท่ากันหมด · tc เขียนเฉพาะราคาหลัก", () => {
    expect(quotaPrices(room(), 7000000, "all")).toEqual({ PriceTC: 7000000, PriceFQ: 7000000, PriceTQ: 7000000 });
    expect(quotaPrices(room(), 7000000, "tc")).toEqual({ PriceTC: 7000000 });
  });
  it("ปัดเป็นจำนวนเต็มบาท", () => {
    expect(quotaPrices(room({ PriceFQ: 3000000 }), 7000000.5, "ratio").PriceTC).toBe(7000001);
  });
});

describe("planBuildingRenames", () => {
  const rooms = [
    room({ Room: "622", Building: "VICTORIA" }),
    room({ Room: "927", Building: "MGB" }),
    room({ Room: "101", Building: "VICTORIA", Project: "OLYMPUS" }),
  ];
  it("แก้เฉพาะโครงการที่ระบุ และคืนห้องชุดใหม่ที่แก้แล้ว", () => {
    const { changes, rooms: after } = planBuildingRenames(rooms, { VICTORIA: "MGB" }, { project: "MARINA GOLDEN BAY VICTORIA" });
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ room: "622", from: "VICTORIA", to: "MGB" });
    expect(after.map((r) => r.Building)).toEqual(["MGB", "MGB", "VICTORIA"]);
  });
  it("ไม่มีอะไรต้องแก้ก็ไม่แก้", () => {
    expect(planBuildingRenames([room({ Building: "MGB" })], { VICTORIA: "MGB" }).changes).toEqual([]);
  });
});

describe("planMergedUnits", () => {
  const opts = { project: "MARINA GOLDEN BAY VICTORIA", priceMode: "ratio" };

  it("รวมคู่: เก็บห้องแรก เปลี่ยนรหัสเป็นรหัสรวม เอาขนาด/ราคาจาก Mango แล้วปิดห้องที่สอง", () => {
    const plan = planMergedUnits([mango()], [room({ Room: "2024" }), room({ Room: "2025" })], opts);
    expect(plan.units).toHaveLength(1);
    const u = plan.units[0];
    expect(u.code).toBe("2024-2025");
    expect(u.keep.room).toBe("2024");
    expect(u.keep.body).toMatchObject({ Room: "2024-2025", Size: 72, PriceTC: 7000000, PriceFQ: 7560000 });
    expect(u.close).toHaveLength(1);
    expect(u.close[0].room).toBe("2025");
    expect(u.close[0].body).toEqual({ Status: CLOSED_STATUS });
    expect(u.close[0].noteAdd).toContain(CLOSED_NOTE);
    expect(summarizeMergePlan(plan)).toMatchObject({ units: 1, close: 1, conflicts: 0 });
  });

  it("รวมสามห้องได้", () => {
    const plan = planMergedUnits(
      [mango({ Room: "4501-4502-4503", Size: 108, Price: 10500000 })],
      ["4501", "4502", "4503"].map((r) => room({ Room: r })), opts,
    );
    expect(plan.units[0].keep.body.Room).toBe("4501-4502-4503");
    expect(plan.units[0].close.map((c) => c.room)).toEqual(["4502", "4503"]);
  });

  it("เก็บห้องที่ถือการจองไว้ ไม่ใช่ห้องแรก — ข้อมูลลูกค้าจะได้ไม่ไปค้างบนห้องที่ปิด", () => {
    const plan = planMergedUnits(
      [mango()],
      [room({ Room: "2024" }), room({ Room: "2025", Status: "Booked", Customer: "คุณเอ", BookingID: "BK-9" })],
      opts,
    );
    expect(plan.units[0].keep.room).toBe("2025");
    expect(plan.units[0].keep.heldBooking).toBe(true);
    expect(plan.units[0].close.map((c) => c.room)).toEqual(["2024"]);
  });

  it("ใบจองคนละรายสองห้อง → ไม่เดา รายงานให้คนตัดสิน", () => {
    const plan = planMergedUnits(
      [mango()],
      [room({ Room: "2024", Status: "Booked", BookingID: "BK-1" }), room({ Room: "2025", Status: "Reserved", BookingID: "BK-2" })],
      opts,
    );
    expect(plan.units).toEqual([]);
    expect(plan.conflicts[0]).toMatchObject({ reason: "two-bookings", code: "2024-2025" });
    // ไม่พิมพ์ชื่อลูกค้าออกรายงาน บอกแค่เลขที่จอง
    expect(plan.conflicts[0].detail).toContain("BK-1");
  });

  it("ใบจองใบเดียวกันกระจายอยู่ทุกห้อง → รวมได้ ใบจองไม่หาย", () => {
    // ยูนิตที่ขายรวมไปแล้วมักถูกบันทึกเป็นใบจองใบเดียวกระจายอยู่ทุกห้องย่อย
    const sale = { Status: "Booked", Customer: "คุณเอ", Mobile: "081-234-5678", BookingID: "BK-7" };
    const plan = planMergedUnits(
      [mango({ Room: "4501-4502-4503" })],
      ["4501", "4502", "4503"].map((r) => room({ Room: r, ...sale })),
      opts,
    );
    expect(plan.conflicts).toEqual([]);
    expect(plan.units).toHaveLength(1);
    expect(plan.units[0].sharedSale).toBe(true);
    expect(plan.units[0].keep.room).toBe("4501");
    expect(plan.units[0].close.map((c) => c.room)).toEqual(["4502", "4503"]);
    expect(summarizeMergePlan(plan)).toMatchObject({ units: 1, sharedSale: 1 });
  });

  it("ไม่ว่างเพราะตัวซิงก์เขียนสถานะไว้เฉยๆ (ไม่มีข้อมูลลูกค้า) → รวมได้ ไม่มีอะไรต้องรักษา", () => {
    const plan = planMergedUnits(
      [mango({ Room: "4601-4602-4603" })],
      ["4601", "4602", "4603"].map((r) => room({ Room: r, Status: "Reserved" })),
      opts,
    );
    expect(plan.conflicts).toEqual([]);
    expect(plan.units[0].keep.room).toBe("4601");
    expect(plan.units[0].sharedSale).toBe(false);
  });

  it("มีข้อมูลลูกค้าห้องเดียว → เก็บห้องนั้น ไม่ถือเป็นใบจองซ้อน", () => {
    const plan = planMergedUnits(
      [mango()],
      [room({ Room: "2024", Status: "Reserved" }), room({ Room: "2025", Status: "Booked", BookingID: "BK-3" })],
      opts,
    );
    expect(plan.conflicts).toEqual([]);
    expect(plan.units[0].keep.room).toBe("2025");
    expect(plan.units[0].keep.hasCustomerData).toBe(true);
  });

  it("Booking รวมไว้แล้วและขนาด/ราคาตรงกัน → ไม่ต้องทำอะไร", () => {
    const whole = room({ Room: "2024-2025", Size: "72", SizeValue: 72, PriceTC: 7000000, Price: 7000000 });
    const plan = planMergedUnits([mango()], [whole], opts);
    expect(plan.units).toEqual([]);
    expect(plan.align).toEqual([]);
    expect(plan.alreadyMerged[0]).toMatchObject({ code: "2024-2025", room: "2024-2025" });
  });

  it("Booking รวมไว้แล้วแต่ขนาด/ราคายังเป็นของห้องเดี่ยว → แก้เฉพาะสองช่องนั้น", () => {
    // ไม่ต้องรันตัวซิงก์ทั้งโครงการ ซึ่งจะแตะราคาทุกห้องที่ต่างกัน (Marina 213 ห้อง)
    const plan = planMergedUnits([mango()], [room({ Room: "2024-2025" })], opts);
    expect(plan.units).toEqual([]);
    expect(plan.alreadyMerged).toEqual([]);
    expect(plan.align).toHaveLength(1);
    expect(plan.align[0].body).toEqual({ Size: 72, PriceTC: 7000000, PriceFQ: 7560000, PriceTQ: 7000000 });
    expect(plan.align[0].body.Room).toBeUndefined();
    const ops = patchOperations({ align: plan.align });
    expect(ops[0].kinds).toEqual(["align"]);
    expect(ops[0].body.Note).toBeUndefined();
  });

  it("มีห้องรวมแล้ว และห้องย่อยปิดเรียบร้อย → ปลายทางที่ถูกต้อง รันซ้ำไม่เตือน", () => {
    // สคริปต์นี้ไม่ลบห้อง มันปิดไว้ "2025" จึงยังชื่อ "2025" อยู่ข้าง "2024-2025" ตลอดไป
    const whole = room({ Room: "2024-2025", Size: "72", SizeValue: 72, PriceTC: 7000000, Price: 7000000 });
    const closed = room({ Room: "2025", Status: CLOSED_STATUS, Note: `รวมเข้ากับห้อง 2024-2025 ตาม Mango | ${CLOSED_NOTE}` });
    const plan = planMergedUnits([mango()], [whole, closed], opts);
    expect(plan.conflicts).toEqual([]);
    expect(plan.units).toEqual([]);
    expect(plan.align).toEqual([]);
    expect(plan.alreadyMerged[0]).toMatchObject({ code: "2024-2025", closedParts: ["2025"] });
  });

  it("มีห้องรวมแล้ว แต่ห้องย่อยยังปิดไม่สนิท → เตือน เพราะยังกดจองได้", () => {
    const whole = room({ Room: "2024-2025" });
    for (const open of [room({ Room: "2025", Status: "Available", Note: CLOSED_NOTE }), room({ Room: "2025", Status: CLOSED_STATUS, Note: "" })]) {
      const plan = planMergedUnits([mango()], [whole, open], opts);
      expect(plan.units).toEqual([]);
      expect(plan.conflicts[0]).toMatchObject({ reason: "duplicate" });
      expect(plan.conflicts[0].detail).toContain("2025");
    }
  });

  it("ห้องรวมที่ปิดห้องย่อยแล้ว ยังตรวจขนาด/ราคาต่อ", () => {
    const whole = room({ Room: "2024-2025" }); // ขนาด/ราคายังเป็นของห้องเดี่ยว
    const closed = room({ Room: "2025", Status: CLOSED_STATUS, Note: CLOSED_NOTE });
    const plan = planMergedUnits([mango()], [whole, closed], opts);
    expect(plan.conflicts).toEqual([]);
    expect(plan.align).toHaveLength(1);
    expect(plan.align[0].body).toMatchObject({ Size: 72, PriceTC: 7000000 });
  });

  it("Booking ไม่มีห้องย่อยเลย → รายงานอย่างเดียว ไม่สร้างห้องใหม่", () => {
    const plan = planMergedUnits([mango()], [room({ Room: "3101" })], opts);
    expect(plan.units).toEqual([]);
    expect(plan.notInBooking[0]).toMatchObject({ code: "2024-2025", parts: ["2024", "2025"] });
  });

  it("มีห้องย่อยไม่ครบ → รวมจากที่มี และบอกว่าขาดห้องไหน", () => {
    const plan = planMergedUnits([mango({ Room: "4501-4502-4503" })], [room({ Room: "4501" }), room({ Room: "4503" })], opts);
    expect(plan.units[0].keep.body.Room).toBe("4501-4502-4503");
    expect(plan.units[0].missingParts).toEqual(["4502"]);
    expect(plan.units[0].close.map((c) => c.room)).toEqual(["4503"]);
  });

  it("Mango ไม่ส่งขนาด/ราคามา → ไม่เขียนทับด้วยค่าว่าง", () => {
    const plan = planMergedUnits([mango({ Size: "", Price: 0 })], [room({ Room: "2024" }), room({ Room: "2025" })], opts);
    expect(plan.units[0].keep.body).toEqual({ Room: "2024-2025" });
  });

  it("ห้องเดี่ยวของ Mango ไม่เข้าแผนนี้", () => {
    const plan = planMergedUnits([mango({ Room: "2024" })], [room({ Room: "2024" })], opts);
    expect(summarizeMergePlan(plan)).toMatchObject({ units: 0, alreadyMerged: 0, conflicts: 0, notInBooking: 0 });
  });

  it("ไม่แตะโครงการอื่น", () => {
    const plan = planMergedUnits(
      [mango({ Project: "OLYMPUS" })],
      [room({ Room: "2024", Project: "OLYMPUS" }), room({ Room: "2025", Project: "OLYMPUS" })],
      opts,
    );
    expect(plan.units).toEqual([]);
  });

  it("ชื่ออาคารไม่ตรงแต่รหัสห้องไม่ซ้ำในโครงการ ก็ยังจับคู่ได้", () => {
    const plan = planMergedUnits([mango()], [room({ Room: "2024", Building: "VICTORIA" }), room({ Room: "2025" })], opts);
    expect(plan.units[0].keep.room).toBe("2024");
  });
});

describe("patchOperations", () => {
  const plan = planMergedUnits([mango()], [room({ Room: "2024", Note: "ห้องมุม" }), room({ Room: "2025" })], { project: "MARINA GOLDEN BAY VICTORIA", priceMode: "ratio" });

  it("ปิดห้องที่ถูกกลืนก่อน แล้วจึงเปลี่ยนรหัสห้องที่เก็บไว้", () => {
    const ops = patchOperations({ units: plan.units });
    expect(ops.map((o) => o.kinds[0])).toEqual(["close", "merge"]);
    expect(ops[0].body.Status).toBe(CLOSED_STATUS);
    expect(ops[0].body.Note).toBe("รวมเข้ากับห้อง 2024-2025 ตาม Mango | NO ACTIVE");
    expect(ops[1].body.Room).toBe("2024-2025");
    expect(ops[1].body.Note).toBe("ห้องมุม | รวมห้อง 2024+2025 เป็นยูนิตเดียวตาม Mango");
  });

  it("ห้องเดียวที่ต้องทั้งเปลี่ยนชื่ออาคารและรวมห้อง ได้คำสั่งเดียว", () => {
    // สองคำสั่งต่อห้องจะชน 409 เพราะ version ขยับไปแล้วหลังคำสั่งแรก
    const ops = patchOperations({ units: plan.units, buildingChanges: [{ id: "id-2024", version: 1, project: "P", room: "2024", from: "VICTORIA", to: "MGB" }] });
    expect(ops).toHaveLength(2);
    const keep = ops.find((o) => o.id === "id-2024");
    expect(keep.kinds.sort()).toEqual(["building", "merge"]);
    expect(keep.body).toMatchObject({ Room: "2024-2025", Building: "MGB" });
  });

  it("ห้องที่ไม่มีอะไรเติมในหมายเหตุ ไม่ส่งช่อง Note ไปด้วย", () => {
    const ops = patchOperations({ buildingChanges: [{ id: "id-622", version: 3, project: "P", room: "622", from: "VICTORIA", to: "MGB" }] });
    expect(ops).toEqual([{ id: "id-622", version: 3, label: "P/VICTORIA/622", body: { Building: "MGB" }, kinds: ["building"], order: 2 }]);
  });

  it("รันซ้ำไม่เติมหมายเหตุซ้ำ", () => {
    const already = planMergedUnits(
      [mango()],
      [room({ Room: "2024", Note: "ห้องมุม | รวมห้อง 2024+2025 เป็นยูนิตเดียวตาม Mango" }), room({ Room: "2025" })],
      { project: "MARINA GOLDEN BAY VICTORIA" },
    );
    const ops = patchOperations({ units: already.units });
    expect(ops.find((o) => o.kinds.includes("merge")).body.Note).toBeUndefined();
  });
});


describe("saleFingerprint / hasCustomerData", () => {
  it("เบอร์โทรที่เขียนต่างรูปแบบถือเป็นใบเดียวกัน", () => {
    expect(saleFingerprint(room({ Mobile: "081-234-5678", BookingID: "bk-1" })))
      .toBe(saleFingerprint(room({ Mobile: "0812345678", BookingID: "BK-1" })));
  });
  it("สถานะไม่ว่างเฉยๆ ไม่ใช่ข้อมูลลูกค้า", () => {
    expect(hasCustomerData(room({ Status: "Booked" }))).toBe(false);
    expect(hasCustomerData(room({ BookingID: "BK-1" }))).toBe(true);
  });
});

describe("codeMarkedInactive", () => {
  it("จับรหัสห้องที่คนทำเครื่องหมายไว้ รวมถึงที่สะกดผิดในข้อมูลจริง", () => {
    for (const c of ["1409 NO ACTIVE", "2005- NO ACTIVE", "2203 -NO ACTIVE", "907 NO ACTICE", "1503 NO ACTVE", "622 (NOT ACTIVE)"]) {
      expect(codeMarkedInactive(c), c).toBe(true);
    }
  });
  it("ไม่จับรหัสห้องปกติ", () => {
    for (const c of ["1409", "2024-2025", "4501-4502-4503", "A115", ""]) expect(codeMarkedInactive(c), c).toBe(false);
  });
});

describe("planOrphanClosures", () => {
  const P = "MARINA GOLDEN BAY VICTORIA";
  const r = (over) => room({ Project: P, ...over });

  it("ห้องที่ทำเครื่องหมายไว้ในรหัสห้องแต่สถานะยังขายได้ → ปิดให้สนิท", () => {
    // เครื่องหมายในรหัสห้องไม่มีโค้ดส่วนไหนอ่าน หน้าจองดูแต่สถานะ จึงยังกดจองได้
    const plan = planOrphanClosures([r({ Room: "1409 NO ACTIVE", Status: "Available", Note: "" })], { project: P });
    expect(plan.close).toHaveLength(1);
    expect(plan.close[0].body).toEqual({ Status: CLOSED_STATUS });
    expect(plan.close[0].noteAdd).toEqual([CLOSED_NOTE]);
    expect(plan.close[0].sellable).toBe(true);
  });

  it("สถานะปิดอยู่แล้วแต่หมายเหตุยังไม่มีคำว่า NO ACTIVE → เติมหมายเหตุอย่างเดียว", () => {
    // ไม่มีคำนี้ในหมายเหตุ unifiedStatus() จะไม่คืน NO_ACTIVE แล้วรายงานจะนับห้องนี้เป็น "จอง"
    const plan = planOrphanClosures([r({ Room: "1409 NO ACTIVE", Status: "Reserved", Note: "ห้องมุม" })], { project: P });
    expect(plan.close[0].body).toEqual({});
    const ops = patchOperations({ orphanClosures: plan.close });
    expect(ops[0].body).toEqual({ Note: "ห้องมุม | NO ACTIVE" });
  });

  it("ปิดสนิทอยู่แล้วไม่แตะ", () => {
    const plan = planOrphanClosures([r({ Room: "1409 NO ACTIVE", Status: "Reserved", Note: "NO ACTIVE" })], { project: P });
    expect(plan.close).toEqual([]);
    expect(plan.alreadyClosed).toHaveLength(1);
  });

  it("ห้องปกติไม่เกี่ยว แม้สถานะว่าง", () => {
    expect(planOrphanClosures([r({ Room: "1409", Status: "Available" })], { project: P }).close).toEqual([]);
  });

  it("ไม่แตะโครงการอื่น", () => {
    expect(planOrphanClosures([r({ Room: "1409 NO ACTIVE", Project: "OLYMPUS" })], { project: P }).close).toEqual([]);
  });

  it("สถานะที่ถือว่ายังขายได้ตรงกับที่หน้าจองยอมให้กด", () => {
    expect(SELLABLE_STATUSES).toEqual(["Available", "Waiting Payment"]);
    for (const st of SELLABLE_STATUSES) {
      expect(planOrphanClosures([r({ Room: "1409 NO ACTIVE", Status: st })], { project: P }).close[0].body.Status).toBe(CLOSED_STATUS);
    }
  });
});


describe("sizePriceBody", () => {
  const cur = room({ Size: "36", SizeValue: 36, PriceTC: 3000000, Price: 3000000, PriceFQ: 3240000, PriceTQ: 3000000 });

  it("ค่าตรงกันอยู่แล้วไม่เขียน", () => {
    expect(sizePriceBody({ Size: 36, Price: 3000000 }, cur, "ratio")).toEqual({});
  });
  it("ต่างกันไม่ถึงเกณฑ์ไม่เขียน (0.01 ตร.ม. · 1 บาท)", () => {
    expect(sizePriceBody({ Size: 36.005, Price: 3000000.4 }, cur, "ratio")).toEqual({});
  });
  it("Mango ไม่ส่งค่ามาไม่เขียน", () => {
    expect(sizePriceBody({ Size: "", Price: 0 }, cur, "ratio")).toEqual({});
    expect(sizePriceBody({}, cur, "ratio")).toEqual({});
  });
  it("ต่างกันจริงเขียนเฉพาะช่องที่ต่าง", () => {
    expect(sizePriceBody({ Size: 72, Price: 3000000 }, cur, "ratio")).toEqual({ Size: 72 });
    expect(sizePriceBody({ Size: 36, Price: 7000000 }, cur, "ratio")).toEqual({ PriceTC: 7000000, PriceFQ: 7560000, PriceTQ: 7000000 });
  });

  describe("โหมด quota (ค่าเริ่มต้น): asking_price2 → TC/TQ · asking_price → FQ", () => {
    it("เขียนแต่ละโควตาจากคอลัมน์ของมัน", () => {
      expect(sizePriceBody({ Size: 36, Price: 7900000, ThaiPrice: 7000000 }, cur)).toEqual({ PriceTC: 7000000, PriceTQ: 7000000, PriceFQ: 7900000 });
    });
    it("ตรงกันแล้วไม่เขียน และต่างเฉพาะ FQ ก็เขียนเฉพาะ FQ", () => {
      expect(sizePriceBody({ Size: 36, Price: 3240000, ThaiPrice: 3000000.4 }, cur)).toEqual({});
      expect(sizePriceBody({ Size: 36, Price: 3500000, ThaiPrice: 3000000 }, cur)).toEqual({ PriceFQ: 3500000 });
    });
    it("Mango ไม่มี asking_price2 → ไม่เอาราคาต่างชาติไปลงช่องไทย", () => {
      expect(sizePriceBody({ Size: 36, Price: 7900000 }, cur)).toEqual({ PriceFQ: 7900000 });
    });
  });
});


describe("isClosedRoom", () => {
  it("ต้องครบทั้งสถานะและหมายเหตุ", () => {
    expect(isClosedRoom(room({ Status: CLOSED_STATUS, Note: CLOSED_NOTE }))).toBe(true);
    expect(isClosedRoom(room({ Status: "Booked", Note: "ห้องมุม | NO ACTIVE" }))).toBe(true);
    // สถานะยังกดจองได้ = ยังไม่ปิด ไม่ว่าหมายเหตุจะเขียนอะไรไว้
    expect(isClosedRoom(room({ Status: "Available", Note: CLOSED_NOTE }))).toBe(false);
    expect(isClosedRoom(room({ Status: "Waiting Payment", Note: CLOSED_NOTE }))).toBe(false);
    // ไม่มีคำในหมายเหตุ = รายงานยังนับเป็นห้องขาย ยังไม่ปิดสนิท
    expect(isClosedRoom(room({ Status: CLOSED_STATUS, Note: "" }))).toBe(false);
  });
});


describe("รหัสห้องรวมคงตัวอักษรตึกไว้ (LOVEIT)", () => {
  const P = "Project LOVEIT";
  const lv = (Room, over = {}) => ({
    id: `id-${Room}`, version: 1, Project: P, Building: "A", Floor: "8", Room,
    Status: "Available", Size: "35.72", SizeValue: 35.72,
    Price: 3568428, PriceTC: 3568428, PriceFQ: 3568428, PriceTQ: 3568428,
    Type: "1 Bedroom", Note: "", Customer: "", Mobile: "", BookingID: "", ...over,
  });
  // Mango เก็บรหัสห้องรวมเป็น "819-820" ไม่มีตัวอักษรตึก
  const mg = { Project: P, Building: "A", Room: "819-820", Type: "2 Bedroom", Price: 7858400, Size: 71.44, Status: "Booked" };

  it("คงตัวอักษรของห้องที่เก็บไว้ ไม่ใช่ใช้รหัสของ Mango ตรงๆ", () => {
    const plan = planMergedUnits([mg], [lv("A819"), lv("A820")], { project: P });
    expect(plan.units[0].keep.body.Room).toBe("A819-820");
    expect(plan.units[0].code).toBe("A819-820");
    expect(plan.units[0].close[0].noteAdd[0]).toContain("A819-820");
    expect(plan.units[0].keep.noteAdd[0]).toBe("รวมห้อง A819+A820 เป็นยูนิตเดียวตาม Mango");
  });

  it("รหัสใหม่ยังจับคู่กับ Mango ได้ — รันซ้ำไม่รวมซ้ำ", () => {
    const merged = lv("A819-820", { Size: "71.44", SizeValue: 71.44, PriceTC: 7858400, Price: 7858400, PriceFQ: 7858400, PriceTQ: 7858400 });
    const closed = lv("A820", { Status: CLOSED_STATUS, Note: `รวมเข้ากับห้อง A819-820 ตาม Mango | ${CLOSED_NOTE}` });
    const plan = planMergedUnits([mg], [merged, closed], { project: P });
    expect(plan.units).toEqual([]);
    expect(plan.conflicts).toEqual([]);
    expect(plan.align).toEqual([]);
    expect(plan.alreadyMerged[0]).toMatchObject({ code: "819-820", room: "A819-820", closedParts: ["A820"] });
  });

  it("โครงการที่รหัสเป็นตัวเลขล้วนไม่เปลี่ยนพฤติกรรม", () => {
    expect(codePrefix("2024")).toBe("");
    expect(codePrefix("A819")).toBe("A");
    expect(codePrefix("APOLLO323")).toBe("APOLLO");
    const plan = planMergedUnits(
      [mango()],
      [room({ Room: "2024" }), room({ Room: "2025" })],
      { project: "MARINA GOLDEN BAY VICTORIA" },
    );
    expect(plan.units[0].keep.body.Room).toBe("2024-2025");
  });
});


describe("FIELDS — เลือกได้ว่าจะรับขนาด/ราคาจาก Mango ไหม", () => {
  /**
   * เคสจริง (Harmonia 2 พ.ย. 2026): ต้องรีบปิด 11 ห้องที่ถูกกลืนแล้วยังกดจองได้
   * แต่ราคาของยูนิตรวม 7 ยูนิตต่างจาก Mango มากถึง 41% ซึ่งยังไม่ได้ตรวจ
   */
  const opts = { project: "MARINA GOLDEN BAY VICTORIA", priceMode: "ratio" };
  const pair = () => [room({ Room: "2024" }), room({ Room: "2025" })];

  it("ค่าเริ่มต้นรับทั้งขนาดและราคา", () => {
    expect(MERGEABLE_FIELDS).toEqual(["size", "price"]);
    const plan = planMergedUnits([mango()], pair(), opts);
    expect(plan.units[0].keep.body).toMatchObject({ Room: "2024-2025", Size: 72, PriceTC: 7000000 });
  });

  it("FIELDS=[] รวมห้องและปิดห้องอย่างเดียว ไม่แตะขนาด/ราคา", () => {
    const plan = planMergedUnits([mango()], pair(), { ...opts, fields: [] });
    expect(plan.units[0].keep.body).toEqual({ Room: "2024-2025" });
    expect(plan.units[0].close[0].body).toEqual({ Status: CLOSED_STATUS });
  });

  it("FIELDS=[size] รับแต่ขนาด", () => {
    const plan = planMergedUnits([mango()], pair(), { ...opts, fields: ["size"] });
    expect(plan.units[0].keep.body).toEqual({ Room: "2024-2025", Size: 72 });
  });

  it("ยูนิตที่รวมไว้แล้วก็ไม่ถูกแตะเมื่อปิดทั้งสองช่อง", () => {
    // ขนาด/ราคาไม่ตรง Mango แต่ FIELDS ว่าง จึงไม่มีอะไรต้องแก้
    const plan = planMergedUnits([mango()], [room({ Room: "2024-2025" })], { ...opts, fields: [] });
    expect(plan.align).toEqual([]);
    expect(plan.alreadyMerged).toHaveLength(1);
  });

  it("การปิดห้องที่ถูกกลืนไม่ขึ้นกับ FIELDS", () => {
    const plan = planOrphanClosures([room({ Project: "MARINA GOLDEN BAY VICTORIA", Room: "1409 NO ACTIVE", Status: "Available" })], opts);
    expect(plan.close[0].body).toEqual({ Status: CLOSED_STATUS });
  });
});
