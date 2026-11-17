import { describe, expect, it } from "vitest";
import { overlayPriceSheet, priceSheetRecords } from "./mangoPriceSheet.mjs";
import { analyzeUnits, mangoRowsToBooking } from "./mangoProbe.mjs";
import { planRoomSync } from "./mangoSync.mjs";

/** หน้าตาไฟล์ export จริง: สองแถวบนเป็นชื่อกลุ่ม/ชื่อไทย แถวที่สามเป็นชื่อคอลัมน์ของ Mango */
const sheet = (dataRows, header = ["pre_event", "pre_event2", "room", "asking_price", "bottom_price", "area", "asking_price2"]) => [
  ["ข้อมูล โครงการ ERP", "", "ข้อมูล บ้าน/ห้อง"],
  ["รหัสยูนิต", "รหัสโครงการ", "ห้อง", "ราคาขาย", "ราคาต่ำสุด", "อาคาร", "ราคาขาย 2"],
  header,
  ...dataRows,
];

describe("priceSheetRecords", () => {
  it("หาแถวหัวตารางจากเนื้อหา แล้วอ่านเฉพาะคอลัมน์ที่ใช้", () => {
    const recs = priceSheetRecords(sheet([
      ["00102026", "2026001", "", "", "", "0", ""],                       // แถวโครงการ ไม่มีราคา
      ["00122026", "2026001", "101", "2972580", "2823951", "A", "2651220"],
      ["", "", "", "", "", "", ""],                                       // แถวว่างท้ายไฟล์
    ]));
    expect(recs).toEqual([
      { pre_event: "00102026", pre_event2: "2026001", room: "", area: "0", asking_price: 0, asking_price2: 0 },
      { pre_event: "00122026", pre_event2: "2026001", room: "101", area: "A", asking_price: 2972580, asking_price2: 2651220 },
    ]);
  });

  it("ไฟล์ผิดชนิดหยุดพร้อมบอกเหตุ ไม่เดินต่อเงียบๆ", () => {
    expect(() => priceSheetRecords([["Project", "Room", "Price"], ["LOVEIT", "A101", 1]])).toThrow(/pre_event/);
    expect(() => priceSheetRecords(sheet([], ["pre_event", "pre_event2", "room", "asking_price"]))).toThrow(/asking_price2/);
    expect(() => priceSheetRecords([])).toThrow();
  });
});

describe("overlayPriceSheet", () => {
  const recs = [
    { pre_event: "00122026", pre_event2: "2026001", room: "101", area: "A", asking_price: 2972580, asking_price2: 2651220 },
    { pre_event: "00132026", pre_event2: "2026001", room: "102", area: "A", asking_price: 2972580, asking_price2: 0 },
    { pre_event: "00142026", pre_event2: "2026001", room: "103", area: "A", asking_price: 6631140, asking_price2: 5914260 },
  ];

  it("เติม asking_price2 ให้แถวสด โดยไม่แตะ asking_price ของสด", () => {
    const live = [{ pre_event: "00122026", pre_event2: "2026001", asking_price: 2972580, revise: 48, active: "Y" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(0, 1));
    expect(pricelist).toEqual([{ pre_event: "00122026", pre_event2: "2026001", asking_price: 2972580, revise: 48, active: "Y", asking_price2: 2651220 }]);
    expect(stats).toMatchObject({ sheetRows: 1, withThaiPrice: 1, applied: 1, added: 0, askingMismatch: [] });
    expect(live[0].asking_price2).toBeUndefined(); // ไม่แก้ของเดิม
  });

  it("asking_price ของสดไม่ตรงกับใบราคา → ใช้ของสด และรายงานว่าใบราคาเก่า", () => {
    const live = [{ pre_event: "00122026", pre_event2: "2026001", asking_price: 3100000, active: "Y" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(0, 1));
    expect(pricelist[0]).toMatchObject({ asking_price: 3100000, asking_price2: 2651220 });
    expect(stats.askingMismatch).toEqual([{ pre_event: "00122026", area: "A", room: "101", live: 3100000, sheet: 2972580 }]);
  });

  it("ใบราคาไม่มี asking_price2 ของห้องนั้น → ไม่ใส่ค่า 0 ลงไป", () => {
    const { pricelist, stats } = overlayPriceSheet([{ pre_event: "00132026", pre_event2: "2026001", asking_price: 2972580, active: "Y" }], recs.slice(1, 2));
    expect(pricelist[0]).not.toHaveProperty("asking_price2");
    expect(stats.applied).toBe(0);
  });

  it("รหัสยูนิตเดียวกันแต่คนละโครงการไม่ถูกจับคู่กัน", () => {
    const { pricelist } = overlayPriceSheet([{ pre_event: "00122026", pre_event2: "2026999", asking_price: 1, active: "Y" }], recs.slice(0, 1));
    expect(pricelist[0]).not.toHaveProperty("asking_price2");
  });

  it("ยูนิตที่ข้อมูลสดไม่มีแถวราคา → เพิ่มจากใบราคา · แถวที่เลิกใช้ (active N) ไม่นับว่ามี", () => {
    const live = [{ pre_event: "00142026", pre_event2: "2026001", asking_price: 6000000, active: "N" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(2));
    expect(stats).toMatchObject({ applied: 0, added: 1 });
    expect(pricelist.at(-1)).toEqual({ pre_event: "00142026", pre_event2: "2026001", asking_price: 6631140, asking_price2: 5914260, active: "Y" });
  });

  it("ต่อกับตัวซิงก์ได้ครบสาย: ใบราคา → pricelist → analyzeUnits → planRoomSync เขียน TC/TQ จาก asking_price2", () => {
    const units = [
      { pre_event2: "2026001", pre_event: "00102026", pre_des: "Project LOVEIT", refcode: "LOV", projrunno: "0", unit_style_name: "Main Project", area_code: "0", room: "" },
      { pre_event2: "2026001", pre_event: "00122026", pre_des: "Project LOVEIT", refcode: "LOV-A101", projrunno: "1", unit_style_name: "1 สตูดิโอ", area_code: "A", area_name: "อาคาร A", room: "101" },
    ];
    const live = [{ pre_event: "00122026", pre_event2: "2026001", asking_price: 2972580, revise: 48, active: "Y" }];
    const { pricelist } = overlayPriceSheet(live, recs.slice(0, 1));
    const { rows } = mangoRowsToBooking(analyzeUnits({ units, pricelist, transaction: [] }).preview);
    expect(rows[0]).toMatchObject({ Price: 2972580, ThaiPrice: 2651220 });
    const booking = [{ Project: rows[0].Project, Building: rows[0].Building, Room: "A101", Status: "Available", Price: 2600000, PriceTC: 2600000, PriceTQ: 2600000, PriceFQ: 2972580 }];
    const plan = planRoomSync(rows, booking, { fields: ["price"] });
    expect(plan.updates[0].changed).toEqual({ price: { from: 2600000, to: 2651220 }, priceTQ: { from: 2600000, to: 2651220 } });
    expect(plan.missingThaiPrice).toEqual([]);
  });
});
