import { describe, expect, it } from "vitest";
import { parsePriceList, planPriceList, putBody } from "./priceList.mjs";

const HEADER = ["No", "Project", "Building", "Unit", "SQM-Updated ", "Type of Unit", "Unit Location", "TQ Price +3%", "FQ Price +3%"];
const sheet = (...rows) => [["  "], [], HEADER, ...rows];
const P = "Love It Wongamat Beach";

describe("parsePriceList", () => {
  it("อ่านห้อง ราคา ขนาด และข้ามล็อบบี้ / รหัสห้องรวม / แถวไม่มีตึก", () => {
    const { records, skipped } = parsePriceList(sheet(
      [1, P, "A", 101, 26, "Studio", "Corner Unit", 2651220.4, 3052920],
      [null, P, "A", 104, null, "Lobby", "Lobby", null, null],
      [178, P, "A", "819-820", 60, "2Bedroom", "Middle Unit", null, null],
      [null, P, "B", "408-409", 77, "2Bedroom", "Middle Unit", 7137900, 8168930],
      [null, P, "B", null, null, null, "Middle Unit", 0, 0],
      [null, " ", "", 5, 1, "x", "y", 1, 1],
    ));
    expect(records).toEqual([{ line: 4, building: "A", unit: "101", type: "Studio", location: "Corner Unit", sqm: 26, tq: 2651220, fq: 3052920 }]);
    expect(skipped.map((s) => `${s.building || "?"}${s.unit || ""}`).sort()).toEqual(["?5", "A819-820", "B", "B408-409"].sort());
    expect(skipped.find((s) => s.unit === "408-409")).toMatchObject({ building: "B", tq: 7137900, fq: 8168930 });
    expect(skipped).toHaveLength(4);
  });

  it("ไฟล์ผิดชนิด (ไม่มีหัวตาราง) ต้อง throw ไม่เดาต่อ", () => {
    expect(() => parsePriceList([["a", "b"], [1, 2]])).toThrow(/หัวตาราง/);
  });
});

const room = (o = {}) => ({ id: "r", Room: "A101", Building: "A", Status: "Available", Size: "26", SizeValue: 26, Price: 2500000, PriceTC: 2500000, PriceTQ: 2500000, PriceFQ: 2900000, ...o });
const rec = (o = {}) => ({ line: 4, building: "A", unit: "101", type: "Studio", location: "", sqm: 26, tq: 2551220, fq: 2952920, ...o });

describe("planPriceList", () => {
  it("ห้องว่าง: แก้ TQ/FQ และขนาดที่ต่าง ไม่แตะอย่างอื่น", () => {
    const p = planPriceList([rec({ sqm: 27 })], [room()]);
    expect(p.updates).toHaveLength(1);
    expect(p.updates[0].changes).toEqual({ PriceTQ: { from: 2500000, to: 2551220 }, PriceFQ: { from: 2900000, to: 2952920 }, Size: { from: 26, to: 27 } });
    expect(p.updates[0].large).toEqual([]);
  });

  it("ห้องที่ขายแล้ว: คงราคาเดิม แต่ขนาดยังแก้ได้ (ค่าเริ่มต้น)", () => {
    const p = planPriceList([rec({ sqm: 27 })], [room({ Status: "Booked" })]);
    expect(p.updates[0].changes).toEqual({ Size: { from: 26, to: 27 } });
    expect(p.skippedStatus[0]).toMatchObject({ room: "A101", status: "Booked" });
    expect(Object.keys(p.skippedStatus[0].wouldChange)).toEqual(["PriceTQ", "PriceFQ"]);
  });

  it("PRICE_SCOPE=all รวมห้องที่ขายแล้ว · SIZE_SCOPE=available ไม่แก้ขนาดห้องที่ขายแล้ว", () => {
    expect(Object.keys(planPriceList([rec()], [room({ Status: "Reserved" })], { priceScope: "all" }).updates[0].changes)).toEqual(["PriceTQ", "PriceFQ"]);
    expect(planPriceList([rec({ sqm: 27 })], [room({ Status: "Booked" })], { sizeScope: "available" }).updates).toHaveLength(0);
  });

  it("แถวไม่มีราคา (tq/fq = 0) ไม่ถูกตีเป็น 0 — ข้ามราคา ขนาดยังใช้ได้", () => {
    const p = planPriceList([rec({ tq: 0, fq: 0, sqm: 27 })], [room()]);
    expect(p.updates[0].changes).toEqual({ Size: { from: 26, to: 27 } });
    expect(p.noPrice).toHaveLength(1);
  });

  it("FQ ต่ำกว่า TQ ไม่เขียนราคา และรายงาน", () => {
    const p = planPriceList([rec({ tq: 3000000, fq: 2900000, sqm: 26 })], [room()]);
    expect(p.updates).toHaveLength(0);
    expect(p.badPrice).toHaveLength(1);
  });

  it("เปลี่ยนมากผิดปกติถูกติดธง large", () => {
    const p = planPriceList([rec({ tq: 5000000, fq: 5500000, sqm: 40 })], [room()]);
    expect(p.updates[0].large.sort()).toEqual(["PriceFQ", "PriceTQ", "Size"]);
  });

  it("ไม่มีห้องใน Booking → missingInBooking · ห้องใน Booking ที่ไม่อยู่ในใบราคา (ตึกเดียวกัน) → notInSheet · ตึกอื่นไม่นับ", () => {
    const p = planPriceList([rec({ unit: "999" })], [room({ id: "1" }), room({ id: "2", Room: "C101", Building: "C" })]);
    expect(p.missingInBooking).toHaveLength(1);
    expect(p.notInSheet.map((r) => r.room)).toEqual(["A101"]);
  });

  it("เลขห้องจับคู่ได้ทั้ง 'A101' และ '101' แต่ต้องตึกเดียวกัน; รหัสซ้ำ → ambiguous ไม่เดา", () => {
    expect(planPriceList([rec()], [room({ Room: "101" })]).updates).toHaveLength(1);
    expect(planPriceList([rec()], [room({ Room: "101", Building: "B" })]).missingInBooking).toHaveLength(1);
    const dup = planPriceList([rec()], [room({ id: "1" }), room({ id: "2", Room: "101" })]);
    expect(dup.ambiguous).toHaveLength(1);
    expect(dup.updates).toHaveLength(0);
  });

  it("ราคาเท่าเดิมไม่ถูกเขียน", () => {
    expect(planPriceList([rec({ tq: 2500000, fq: 2900000 })], [room()]).unchanged).toEqual(["A101"]);
  });
});

describe("putBody", () => {
  it("แก้ราคา: ส่งค่าเดิมของ Price และ PriceTC กลับไปด้วย กันเซิร์ฟเวอร์คำนวณทับ", () => {
    const p = planPriceList([rec()], [room({ PriceTC: 2400000 })]);
    expect(putBody(p.updates[0])).toEqual({ Price: 2500000, PriceTC: 2400000, PriceTQ: 2551220, PriceFQ: 2952920 });
  });
  it("แก้เฉพาะขนาด: ส่งแค่ Size ไม่ส่งช่องราคา", () => {
    const p = planPriceList([rec({ tq: 2500000, fq: 2900000, sqm: 27 })], [room()]);
    expect(putBody(p.updates[0])).toEqual({ Size: "27" });
  });
  it("แก้ TQ ตัวเดียว: FQ ส่งค่าเดิม", () => {
    const p = planPriceList([rec({ fq: 2900000 })], [room()]);
    expect(putBody(p.updates[0])).toMatchObject({ PriceTQ: 2551220, PriceFQ: 2900000 });
  });
});
