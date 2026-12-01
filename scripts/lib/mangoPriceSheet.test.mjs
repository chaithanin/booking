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
      { pre_event: "00102026", pre_event2: "2026001", room: "", area: "0", asking_price: 0, thai_price: 0 },
      { pre_event: "00122026", pre_event2: "2026001", room: "101", area: "A", asking_price: 2972580, thai_price: 2651220 },
    ]);
  });

  it("ไฟล์ผิดชนิดหยุดพร้อมบอกเหตุ ไม่เดินต่อเงียบๆ", () => {
    expect(() => priceSheetRecords([["Project", "Room", "Price"], ["LOVEIT", "A101", 1]])).toThrow(/pre_event/);
    expect(() => priceSheetRecords(sheet([], ["pre_event", "pre_event2", "room", "asking_price"]))).toThrow(/asking_price2/);
    expect(() => priceSheetRecords([])).toThrow();
  });
});

describe("priceSheetRecords — เลือกคอลัมน์ราคาไทย (THAI_PRICE_COLUMN)", () => {
  /** ตัวเลขจริงของ Marina 601 และ 602 จากใบราคา 1 ธ.ค. 2026 — ใบราคา Marina ไม่มี asking_price2 */
  const marina = sheet([
    ["00132021", "2021001", "601", "2990000", "2726500", "VICTORIA", ""],
    ["00142021", "2021001", "602", "2990000", "2764500", "VICTORIA", ""],
  ]);

  it("ค่าเริ่มต้นอ่าน asking_price2 — ใบราคา Marina จึงไม่มีราคาไทยเลย", () => {
    expect(priceSheetRecords(marina).map((r) => r.thai_price)).toEqual([0, 0]);
  });

  it("bottom_price → ราคาไทยของ Marina · asking_price ยังเป็นราคาต่างชาติ", () => {
    expect(priceSheetRecords(marina, { thaiColumn: "bottom_price" })).toEqual([
      { pre_event: "00132021", pre_event2: "2021001", room: "601", area: "VICTORIA", asking_price: 2990000, thai_price: 2726500 },
      { pre_event: "00142021", pre_event2: "2021001", room: "602", area: "VICTORIA", asking_price: 2990000, thai_price: 2764500 },
    ]);
  });

  it("คอลัมน์ที่ไม่รองรับ หรือไม่มีในไฟล์ → หยุดพร้อมบอกเหตุ", () => {
    expect(() => priceSheetRecords(marina, { thaiColumn: "special_price" })).toThrow(/ไม่รองรับ/);
    expect(() => priceSheetRecords(sheet([], ["pre_event", "pre_event2", "room", "asking_price", "area", "asking_price2"]), { thaiColumn: "bottom_price" })).toThrow(/bottom_price/);
  });

  it("ต่อครบสาย: bottom_price ของใบราคา → TC/TQ · asking_price สด → FQ", () => {
    const units = [
      { pre_event2: "2021001", pre_event: "00102021", pre_des: "Marina Golden Bay", refcode: "MGB", projrunno: "0", unit_style_name: "Main Project", area_code: "0", room: "" },
      { pre_event2: "2021001", pre_event: "00132021", pre_des: "Marina Golden Bay", refcode: "MGB-601", projrunno: "1", unit_style_name: "1 ห้องนอน", area_code: "VICTORIA", area_name: "VICTORIA", room: "601" },
    ];
    const live = [{ pre_event: "00132021", pre_event2: "2021001", asking_price: 2990000, revise: 3, active: "Y" }];
    const { pricelist, stats } = overlayPriceSheet(live, priceSheetRecords(marina, { thaiColumn: "bottom_price" }));
    expect(stats).toMatchObject({ withThaiPrice: 2, applied: 1, askingMismatch: [] });
    const { rows } = mangoRowsToBooking(analyzeUnits({ units, pricelist, transaction: [] }).preview);
    expect(rows[0]).toMatchObject({ Room: "601", Price: 2990000, ThaiPrice: 2726500 });
    const booking = [{ Project: rows[0].Project, Building: rows[0].Building, Room: "601", Status: "Available", Price: 2990000, PriceTC: 2990000, PriceTQ: 2990000, PriceFQ: 2990000 }];
    const plan = planRoomSync(rows, booking, { fields: ["price"] });
    expect(plan.updates[0].row).toMatchObject({ Price: 2726500, "Price TC": 2726500, "Price TQ": 2726500 });
    expect(plan.updates[0].changed.priceFQ).toBeUndefined();
  });
});

describe("overlayPriceSheet", () => {
  const recs = [
    { pre_event: "00122026", pre_event2: "2026001", room: "101", area: "A", asking_price: 2972580, thai_price: 2651220 },
    { pre_event: "00132026", pre_event2: "2026001", room: "102", area: "A", asking_price: 2972580, thai_price: 0 },
    { pre_event: "00142026", pre_event2: "2026001", room: "103", area: "A", asking_price: 6631140, thai_price: 5914260 },
  ];

  it("เติม asking_price2 ให้แถวสด โดยไม่แตะ asking_price ของสด", () => {
    const live = [{ pre_event: "00122026", pre_event2: "2026001", asking_price: 2972580, revise: 48, active: "Y" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(0, 1));
    expect(pricelist).toEqual([{ pre_event: "00122026", pre_event2: "2026001", asking_price: 2972580, revise: 48, active: "Y", thai_price: 2651220 }]);
    expect(stats).toMatchObject({ sheetRows: 1, withThaiPrice: 1, applied: 1, added: 0, askingMismatch: [] });
    expect(live[0].thai_price).toBeUndefined(); // ไม่แก้ของเดิม
  });

  it("asking_price ของสดไม่ตรงกับใบราคา → ใช้ของสด และรายงานว่าใบราคาเก่า", () => {
    const live = [{ pre_event: "00122026", pre_event2: "2026001", asking_price: 3100000, active: "Y" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(0, 1));
    expect(pricelist[0]).toMatchObject({ asking_price: 3100000, thai_price: 2651220 });
    expect(stats.askingMismatch).toEqual([{ pre_event: "00122026", area: "A", room: "101", live: 3100000, sheet: 2972580 }]);
  });

  it("ใบราคาไม่มี asking_price2 ของห้องนั้น → ไม่ใส่ค่า 0 ลงไป", () => {
    const { pricelist, stats } = overlayPriceSheet([{ pre_event: "00132026", pre_event2: "2026001", asking_price: 2972580, active: "Y" }], recs.slice(1, 2));
    expect(pricelist[0]).not.toHaveProperty("thai_price");
    expect(stats.applied).toBe(0);
  });

  it("รหัสยูนิตเดียวกันแต่คนละโครงการไม่ถูกจับคู่กัน", () => {
    const { pricelist } = overlayPriceSheet([{ pre_event: "00122026", pre_event2: "2026999", asking_price: 1, active: "Y" }], recs.slice(0, 1));
    expect(pricelist[0]).not.toHaveProperty("thai_price");
  });

  it("ยูนิตที่ข้อมูลสดไม่มีแถวราคา → เพิ่มจากใบราคา · แถวที่เลิกใช้ (active N) ไม่นับว่ามี", () => {
    const live = [{ pre_event: "00142026", pre_event2: "2026001", asking_price: 6000000, active: "N" }];
    const { pricelist, stats } = overlayPriceSheet(live, recs.slice(2));
    expect(stats).toMatchObject({ applied: 0, added: 1 });
    expect(pricelist.at(-1)).toEqual({ pre_event: "00142026", pre_event2: "2026001", asking_price: 6631140, thai_price: 5914260, active: "Y" });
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
