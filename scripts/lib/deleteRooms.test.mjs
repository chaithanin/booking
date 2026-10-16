import { describe, expect, it } from "vitest";
import { isEmptyRoom, parsePattern, planDeletion } from "./deleteRooms.mjs";

const room = (over = {}) => ({
  id: "r1", Room: "0101", Building: "A", Floor: "1", Status: "Available",
  Price: 0, PriceTC: 0, PriceFQ: 0, PriceTQ: 0,
  Customer: "", Mobile: "", Sale: "", Agency: "", BookingId: "", Payment: "", Note: "",
  ...over,
});

describe("isEmptyRoom — ห้องที่สร้างมาเปล่าๆ", () => {
  it("ห้องว่างไม่มีข้อมูลเลย ลบได้", () => {
    expect(isEmptyRoom(room())).toBe(true);
  });

  it("มีราคาแม้ช่องเดียวก็ลบไม่ได้ — ห้องที่นำเข้าจากข้อมูลจริงมีราคาเสมอ", () => {
    expect(isEmptyRoom(room({ PriceTC: 2_400_000 }))).toBe(false);
    expect(isEmptyRoom(room({ PriceFQ: 1 }))).toBe(false);
  });

  it("สถานะไม่ว่างลบไม่ได้", () => {
    for (const s of ["Booked", "Pending", "Waiting Payment", "Reserved"]) {
      expect(isEmptyRoom(room({ Status: s })), s).toBe(false);
    }
  });

  it("มีลูกค้า/เบอร์/เซลล์/เอเจนซี่/เลขใบจอง/โน้ต ลบไม่ได้", () => {
    for (const k of ["Customer", "Mobile", "Sale", "Agency", "BookingId", "Payment", "Note"]) {
      expect(isEmptyRoom(room({ [k]: "x" })), k).toBe(false);
    }
  });

  it("ขีด (-) ถือว่าไม่ได้กรอก", () => {
    expect(isEmptyRoom(room({ Customer: " - " }))).toBe(true);
  });

  it("ห้องที่มีแค่ประเภทกับขนาด ยังถือว่าเปล่า — เป็นค่าที่ติดมาตอนสร้าง", () => {
    expect(isEmptyRoom(room({ Type: "1 Bedroom", SizeValue: 35 }))).toBe(true);
  });
});

describe("planDeletion", () => {
  const rooms = [
    room({ id: "a", Room: "0101" }),
    room({ id: "b", Room: "0102" }),
    room({ id: "c", Room: "101", PriceTC: 2_400_000 }),
    room({ id: "d", Room: "102", PriceTC: 2_500_000, Status: "Booked", Customer: "คุณเอ" }),
  ];

  it("เลือกตามเลขห้องที่ระบุ", () => {
    const p = planDeletion(rooms, { codes: ["0101", "0102"] });
    expect(p.deletable.map((r) => r.Room)).toEqual(["0101", "0102"]);
    expect(p.protectedRooms).toEqual([]);
  });

  it("เลือกตามรูปแบบ แล้วกันห้องที่มีข้อมูลออกให้เอง", () => {
    // ^0\\d{3}$ ตรงกับ 0101/0102 เท่านั้น ไม่ตรงกับ 101/102
    const p = planDeletion(rooms, { pattern: parsePattern("^0\\d{3}$") });
    expect(p.matched.map((r) => r.Room)).toEqual(["0101", "0102"]);
  });

  it("ถ้ารูปแบบดันไปตรงกับห้องจริงด้วย ห้องที่มีข้อมูลต้องไม่อยู่ในกองที่ลบได้", () => {
    const p = planDeletion(rooms, { pattern: /^\d+$/ });
    expect(p.matched).toHaveLength(4);
    expect(p.deletable.map((r) => r.Room)).toEqual(["0101", "0102"]);
    expect(p.protectedRooms.map((r) => r.Room)).toEqual(["101", "102"]);
  });

  it("ไม่ได้ระบุอะไรเลย ไม่เลือกห้องไหนเลย — กันลบยกโครงการโดยอุบัติเหตุ", () => {
    expect(planDeletion(rooms, {})).toEqual({ matched: [], deletable: [], protectedRooms: [] });
    expect(planDeletion(rooms, { codes: [] })).toEqual({ matched: [], deletable: [], protectedRooms: [] });
  });

  it("เทียบเลขห้องแบบไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง", () => {
    const p = planDeletion([room({ Room: " a101 " })], { codes: ["A101"] });
    expect(p.matched).toHaveLength(1);
  });

  it("รูปแบบที่เขียนผิดคืน null ผู้เรียกต้องหยุด ไม่ใช่ลบทุกห้อง", () => {
    expect(parsePattern("[")).toBeNull();
    expect(parsePattern("")).toBeNull();
  });
});
