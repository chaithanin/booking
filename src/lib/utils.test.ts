import { describe, expect, it } from "vitest";
import { compareRoomCodes, getBookingFee, isTwoBedroom, parseRoomCode } from "./utils";

describe("parseRoomCode", () => {
  it("splits Marina codes into floor and unit (927 = floor 9 unit 27, 1004 = floor 10 unit 04)", () => {
    expect(parseRoomCode({ Room: "927" })).toMatchObject({ floor: 9, unit: 27 });
    expect(parseRoomCode({ Room: "1004" })).toMatchObject({ floor: 10, unit: 4 });
    expect(parseRoomCode({ Room: "5027" })).toMatchObject({ floor: 50, unit: 27 });
    expect(parseRoomCode({ Room: "927", Floor: "9" })).toMatchObject({ floor: 9, unit: 27 }); // คอลัมน์ Floor มาก่อน
  });

  it("keeps a letter prefix for LOVEIT style codes", () => {
    expect(parseRoomCode({ Room: "A101" })).toMatchObject({ prefix: "A", floor: 1, unit: 1 });
    expect(parseRoomCode({ Room: "B1205" })).toMatchObject({ prefix: "B", floor: 12, unit: 5 });
  });
});

describe("compareRoomCodes", () => {
  it("orders by floor then unit instead of string order", () => {
    const codes = ["1004", "927", "615", "1003", "928", "5027"].map((Room) => ({ Room }));
    expect([...codes].sort(compareRoomCodes).map((r) => r.Room)).toEqual(["615", "927", "928", "1003", "1004", "5027"]);
  });

  it("orders letter-prefixed codes by prefix first", () => {
    const codes = ["B101", "A203", "A101"].map((Room) => ({ Room }));
    expect(codes.sort(compareRoomCodes).map((r) => r.Room)).toEqual(["A101", "A203", "B101"]);
  });
});

describe("isTwoBedroom", () => {
  // ชื่อประเภทห้องสะกดต่างกันทุกโครงการ ต้องจับได้ทุกแบบที่มีอยู่จริงในระบบ
  it.each(["2 Bedroom", "2 Bedroom Corner", "2Bedroom", "2Bed", "2Beds", "2BR", "2BR-A", "Two Bedrooms", "2 ห้องนอน", "2 ห้องนอน combine"])(
    "ถือว่า %s เป็นสองห้องนอน",
    (type) => expect(isTwoBedroom(type)).toBe(true),
  );

  it.each(["Studio", "1 Bedroom", "1 Bedroom Corner", "1BR", "1 ห้องนอน", "สตูดิโอ", "Lobby", "", "  "])(
    "ไม่ถือว่า %s เป็นสองห้องนอน",
    (type) => expect(isTwoBedroom(type)).toBe(false),
  );

  it("รับค่าที่ไม่ใช่ข้อความได้", () => {
    expect(isTwoBedroom(undefined)).toBe(false);
    expect(isTwoBedroom(null)).toBe(false);
  });
});

describe("getBookingFee", () => {
  it("ห้องสองห้องนอนเก็บ 200,000", () => {
    expect(getBookingFee({ Project: "Project LOVEIT", Building: "A", Type: "2 Bedroom" })).toBe(200000);
    expect(getBookingFee({ Project: "OLYMPUS", Building: "APOLLO", Type: "2 ห้องนอน" })).toBe(200000);
  });

  it("ห้องอื่นเก็บ 100,000", () => {
    expect(getBookingFee({ Project: "Project LOVEIT", Building: "A", Type: "1 Bedroom" })).toBe(100000);
    expect(getBookingFee({ Project: "Project LOVEIT", Building: "A", Type: "Studio" })).toBe(100000);
    expect(getBookingFee({ Project: "Project LOVEIT", Building: "A", Type: "" })).toBe(100000);
  });

  it("LUMINA ยังเก็บ 200,000 ตามเดิมไม่ว่าประเภทอะไร", () => {
    expect(getBookingFee({ Project: "Project LUMINA", Building: "LUMINA", Type: "Studio" })).toBe(200000);
    expect(getBookingFee({ Project: "", Building: "HOUSE", Type: "1 Bedroom" })).toBe(200000);
  });

  it("ไม่มีห้องคืน 0", () => {
    expect(getBookingFee(null)).toBe(0);
    expect(getBookingFee(undefined)).toBe(0);
  });
});
