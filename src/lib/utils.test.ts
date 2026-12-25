import { describe, expect, it } from "vitest";
import { ROOM_STATUSES } from "../../server/lib/rooms";
import {
  STATUS_FILTERS,
  compareRoomCodes,
  getBookingFee,
  isSoldRoom,
  isTwoBedroom,
  PRICE_NOT_AVAILABLE,
  matchesStatusFilter,
  parseRoomCode,
  roomShareUrl,
  sameRoomCode,
} from "./utils";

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
  it("ห้องรวมใช้รหัสแรกเป็นตัวแทน ไม่อ่านตัวเลขทั้งก้อนติดกัน", () => {
    // "20242025" ทั้งก้อนจะได้ชั้น 202420 ซึ่งหลุดออกจากช่วงชั้นและไปอยู่ท้ายสุดเวลาเรียง
    expect(parseRoomCode({ Room: "2024-2025" })).toMatchObject({ floor: 20, unit: 24 });
    expect(parseRoomCode({ Room: "4501-4502-4503" })).toMatchObject({ floor: 45, unit: 1 });
    expect(parseRoomCode({ Room: "4926 - 4927 - 4928" })).toMatchObject({ floor: 49, unit: 26 });
    // คอลัมน์ Floor ยังมาก่อนเหมือนเดิม
    expect(parseRoomCode({ Room: "2024-2025", Floor: "20" })).toMatchObject({ floor: 20, unit: 24 });
    // ห้องที่คนทำเครื่องหมายไว้ในรหัสห้อง ยังอ่านเลขห้องเดิมได้
    expect(parseRoomCode({ Room: "2005- NO ACTIVE" })).toMatchObject({ floor: 20, unit: 5 });
    expect(parseRoomCode({ Room: "907 NO ACTICE" })).toMatchObject({ floor: 9, unit: 7 });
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

describe("STATUS_FILTERS", () => {
  // เทสนี้คือตัวที่จะจับบั๊กเดิมได้: ฟิลเตอร์ "Sold" เทียบกับ "Sold"/"Sale" ที่ไม่มีอยู่ในฐานข้อมูล
  // จึงคืนศูนย์ห้องมาตลอด ถ้า ROOM_STATUSES เปลี่ยนในอนาคต เทสนี้จะพังก่อนขึ้น production
  it("ทุกสถานะที่ฟิลเตอร์อ้างถึงต้องมีอยู่จริงใน ROOM_STATUSES", () => {
    const real = new Set<string>(ROOM_STATUSES);
    for (const [option, statuses] of Object.entries(STATUS_FILTERS)) {
      expect(statuses.length, `ตัวเลือก ${option} ไม่ได้ชี้ไปสถานะไหนเลย`).toBeGreaterThan(0);
      for (const st of statuses) expect(real, `ตัวเลือก ${option} อ้างสถานะ "${st}" ที่ไม่มีในฐานข้อมูล`).toContain(st);
    }
  });

  it("ทุกสถานะในฐานข้อมูลต้องหาเจอด้วยตัวเลือกใดตัวเลือกหนึ่ง", () => {
    const covered = new Set(Object.values(STATUS_FILTERS).flat());
    for (const st of ROOM_STATUSES) expect(covered, `ไม่มีตัวเลือกไหนหาห้องสถานะ "${st}" ได้`).toContain(st);
  });
});

describe("matchesStatusFilter", () => {
  it("ขายแล้ว = Booked (บั๊กเดิมคืน false ให้ทุกห้อง)", () => {
    expect(matchesStatusFilter("Booked", "Sold")).toBe(true);
    expect(matchesStatusFilter("Available", "Sold")).toBe(false);
  });
  it("ว่างนับเฉพาะ Available", () => {
    expect(matchesStatusFilter("Available", "Available")).toBe(true);
    for (const st of ["Booked", "Reserved", "Pending", "Waiting Payment"]) {
      expect(matchesStatusFilter(st, "Available")).toBe(false);
    }
  });
  it("รอยืนยันรวม Pending / Reserved / Waiting Payment", () => {
    for (const st of ["Pending", "Reserved", "Waiting Payment"]) {
      expect(matchesStatusFilter(st, "Pending")).toBe(true);
    }
    expect(matchesStatusFilter("Booked", "Pending")).toBe(false);
  });
  it("All หรือค่าที่ไม่รู้จักผ่านหมด ไม่กรองห้องทิ้งเงียบๆ", () => {
    expect(matchesStatusFilter("Booked", "All")).toBe(true);
    expect(matchesStatusFilter("Booked", "")).toBe(true);
    expect(matchesStatusFilter("Booked", "ไม่มีตัวเลือกนี้")).toBe(true);
  });
  it("ช่องว่างหน้าหลังและค่าว่างไม่ทำให้พัง", () => {
    expect(matchesStatusFilter(" Booked ", "Sold")).toBe(true);
    expect(matchesStatusFilter(null, "Sold")).toBe(false);
    expect(matchesStatusFilter(undefined, "Available")).toBe(false);
  });
});

describe("sameRoomCode", () => {
  it("เทียบแบบไม่สนตัวพิมพ์และช่องว่าง", () => {
    expect(sameRoomCode("A1203", "a1203")).toBe(true);
    expect(sameRoomCode(" A819-820 ", "a819-820")).toBe(true);
  });
  it("ห้องละห้องไม่ตรงกัน และค่าว่างไม่ตรงกับอะไรเลย", () => {
    expect(sameRoomCode("A1203", "A1204")).toBe(false);
    expect(sameRoomCode("", "")).toBe(false);
    expect(sameRoomCode(null, undefined)).toBe(false);
  });
});

describe("roomShareUrl", () => {
  it("ใส่โครงการมาด้วยเพราะรหัสห้องซ้ำกันข้ามโครงการได้", () => {
    expect(roomShareUrl("loveit", "A1203", "https://booking.chaithanin.com"))
      .toBe("https://booking.chaithanin.com/?project=loveit&room=A1203");
  });
  it("หนีอักขระพิเศษในรหัสห้องให้ถูก (ห้องคอมบายมีขีด ห้อง Lumina มีช่องว่าง)", () => {
    expect(roomShareUrl("loveit", "A819-820", "https://x.test")).toBe("https://x.test/?project=loveit&room=A819-820");
    expect(roomShareUrl("lumina", "PLOT 69", "https://x.test")).toBe("https://x.test/?project=lumina&room=PLOT+69");
  });
});

describe("isSoldRoom", () => {
  it("is true only for Booked, the status the page calls Sold", () => {
    expect(isSoldRoom({ Status: "Booked" })).toBe(true);
    for (const status of ROOM_STATUSES.filter((x) => x !== "Booked")) expect(isSoldRoom({ Status: status })).toBe(false);
  });
  it("is false for a missing room or status", () => {
    expect(isSoldRoom(null)).toBe(false);
    expect(isSoldRoom(undefined)).toBe(false);
    expect(isSoldRoom({})).toBe(false);
  });
  it("shows N/A where a price would be", () => { expect(PRICE_NOT_AVAILABLE).toBe("N/A"); });
});

describe("isPriceVisible / statusInsteadOfPrice / priceOrStatus", () => {
  it("แสดงราคาเฉพาะห้อง Available — สถานะอื่นทุกแบบซ่อน", async () => {
    const { isPriceVisible } = await import("./utils");
    expect(isPriceVisible({ Status: "Available" })).toBe(true);
    for (const s of ["Reserved", "Pending", "Waiting Payment", "Booked"]) expect(isPriceVisible({ Status: s }), s).toBe(false);
    expect(isPriceVisible({})).toBe(false);
    expect(isPriceVisible(null)).toBe(false);
  });
  it("แสดงสถานะแทนราคา (Booked = Sold) และคืนราคากลับเมื่อห้องกลับเป็น Available", async () => {
    const { priceOrStatus, statusInsteadOfPrice } = await import("./utils");
    expect(statusInsteadOfPrice({ Status: "Booked" })).toBe("Sold");
    expect(priceOrStatus({ Status: "Reserved" }, "2,990,000")).toBe("Reserved");
    expect(priceOrStatus({ Status: "Waiting Payment" }, "2,990,000")).toBe("Waiting Payment");
    expect(priceOrStatus({ Status: "Available" }, "2,990,000")).toBe("2,990,000");
  });
});

describe("selectedQuotaCode", () => {
  it("รับรหัสและชื่อเต็ม คืน TC/TQ/FQ ส่วนค่าว่างหรือไม่รู้จักถือว่ายังไม่เลือก", async () => {
    const { selectedQuotaCode } = await import("./utils");
    expect(selectedQuotaCode({ Quota: "tc" })).toBe("TC");
    expect(selectedQuotaCode({ Quota: "Thai Company" })).toBe("TC");
    expect(selectedQuotaCode({ Quota: "Thai" })).toBe("TQ");
    expect(selectedQuotaCode({ Quota: "TQ" })).toBe("TQ");
    expect(selectedQuotaCode({ Quota: "Foreigner" })).toBe("FQ");
    for (const q of ["", undefined, null, "XX"]) expect(selectedQuotaCode({ Quota: q as any }), String(q)).toBe("");
    expect(selectedQuotaCode(null)).toBe("");
  });
});
