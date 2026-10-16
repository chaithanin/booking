import { describe, expect, it } from "vitest";
import { bedroomsOfRoom, matchRoomToType, planAssignment, suffixOf, suffixQuestions } from "./assignTypes.mjs";

const types = [
  { building: "A", type: "TYPE 001", sqm: 26, bedrooms: 0 },
  { building: "A", type: "TYPE 002", sqm: 26, bedrooms: 0 },
  { building: "A", type: "TYPE 005", sqm: 37, bedrooms: 1 },
  { building: "A", type: "TYPE 008", sqm: 50, bedrooms: 1 },
  { building: "A", type: "TYPE 009", sqm: 51, bedrooms: 2 },
  { building: "C", type: "TYPE 007", sqm: 50, bedrooms: 2 },
];
const room = (over = {}) => ({ id: "r1", Room: "A203", Building: "A", SizeValue: 51, Type: "2 Bedroom", ...over });

describe("bedroomsOfRoom", () => {
  it("อ่านจำนวนห้องนอนจากชื่อประเภทปัจจุบันของห้อง", () => {
    expect(bedroomsOfRoom({ Type: "Studio" })).toBe(0);
    expect(bedroomsOfRoom({ Type: "1 Bedroom" })).toBe(1);
    expect(bedroomsOfRoom({ Type: "2 BEDROOM" })).toBe(2);
    expect(bedroomsOfRoom({ Type: "Pool Villa" })).toBeNull();
    expect(bedroomsOfRoom({ Type: "" })).toBeNull();
  });
});

describe("matchRoomToType", () => {
  it("ขนาดชี้ชัดแบบเดียว จับคู่ได้เลย", () => {
    expect(matchRoomToType(room({ SizeValue: 37, Type: "1 Bedroom" }), types).type?.type).toBe("TYPE 005");
  });

  it("ห้อง A203 ขนาด 51 สองห้องนอน ต้องได้ TYPE 009 ไม่ใช่ TYPE 008 ตามแผนที่รูปเก่าในโค้ด", () => {
    expect(matchRoomToType(room(), types).type?.type).toBe("TYPE 009");
  });

  it("ขนาดเดียวกันมีหลายแบบ ไม่เดาให้ — คืน null พร้อมรายชื่อที่เป็นไปได้", () => {
    const m = matchRoomToType(room({ SizeValue: 26, Type: "Studio" }), types);
    expect(m.type).toBeNull();
    expect(m.candidates.map((t) => t.type)).toEqual(["TYPE 001", "TYPE 002"]);
  });

  it("จำนวนห้องนอนช่วยตัดตัวเลือกได้ เมื่อขนาดเท่ากันแต่ห้องนอนต่างกัน", () => {
    const t = [...types, { building: "A", type: "TYPE 099", sqm: 51, bedrooms: 1 }];
    expect(matchRoomToType(room({ SizeValue: 51, Type: "1 Bedroom" }), t).type?.type).toBe("TYPE 099");
    expect(matchRoomToType(room({ SizeValue: 51, Type: "2 Bedroom" }), t).type?.type).toBe("TYPE 009");
  });

  it("ไม่ข้ามไปหยิบแบบของตึกอื่นแม้ขนาดจะตรง", () => {
    const m = matchRoomToType(room({ Building: "D", SizeValue: 50, Type: "2 Bedroom" }), types);
    expect(m.type).toBeNull();
    expect(m.reason).toMatch(/ไม่มีแบบห้องของตึกนี้/);
  });

  it("ยอมให้ขนาดคลาดได้ตามที่สั่ง และขนาดตรงเป๊ะชนะเสมอ", () => {
    // ตึก C ในระบบขนาด 51 แต่แบบจริงคือ 50
    expect(matchRoomToType({ Building: "C", SizeValue: 51, Type: "2 Bedroom" }, types, 2).type?.type).toBe("TYPE 007");
    expect(matchRoomToType({ Building: "C", SizeValue: 51, Type: "2 Bedroom" }, types, 0).type).toBeNull();
    // ห้องตึก A ขนาด 51 ต้องได้ 51 ไม่ใช่ 50 แม้จะเปิด tolerance
    expect(matchRoomToType(room(), types, 2).type?.type).toBe("TYPE 009");
  });

  it("ห้องที่ยังไม่ได้กรอกขนาด จับคู่ไม่ได้ และบอกเหตุผล", () => {
    const m = matchRoomToType(room({ SizeValue: 0 }), types);
    expect(m.type).toBeNull();
    expect(m.reason).toMatch(/ขนาด/);
  });
});

describe("planAssignment", () => {
  it("แยกเป็นกอง: เปลี่ยน / ตรงอยู่แล้ว / ชี้ชัดไม่ได้ / จับคู่ไม่ได้ / ข้ามล็อบบี้", () => {
    const rooms = [
      room({ id: "1", Room: "A203", SizeValue: 51, Type: "2 Bedroom" }),
      room({ id: "2", Room: "A205", SizeValue: 37, Type: "1 Bedroom" }),
      room({ id: "3", Room: "A101", SizeValue: 26, Type: "Studio" }),
      room({ id: "4", Room: "A999", SizeValue: 99, Type: "1 Bedroom" }),
      room({ id: "5", Room: "A000", Type: "Lobby", SizeValue: 0 }),
      room({ id: "6", Room: "A207", SizeValue: 51, Type: "A · TYPE 009" }),
    ];
    const p = planAssignment(rooms, types);
    expect(p.assign.map((a) => [a.room.Room, a.to])).toEqual([["A203", "A · TYPE 009"], ["A205", "A · TYPE 005"]]);
    expect(p.ambiguous.map((a) => a.room.Room)).toEqual(["A101"]);
    expect(p.unmatched.map((a) => a.room.Room)).toEqual(["A999"]);
    expect(p.skipped.map((r) => r.Room)).toEqual(["A000"]);
    expect(p.unchanged.map((r) => r.Room)).toEqual(["A207"]);
  });

  it("รันซ้ำรอบสอง ห้องที่ผูกไว้แล้วต้องไม่กลับมาเป็น \"ชี้ชัดไม่ได้\" อีก", () => {
    // หลังผูกแล้วห้องชื่อ "A · TYPE 001" ซึ่งอ่านจำนวนห้องนอนไม่ออก ขนาด 26 จึงกลับมามีสองตัวเลือก
    const p = planAssignment([room({ Room: "A101", SizeValue: 26, Type: "A · TYPE 001" })], types);
    expect(p.ambiguous).toHaveLength(0);
    expect(p.unchanged.map((r) => r.Room)).toEqual(["A101"]);
  });

  it("ห้องที่ผูกไว้ถูกแล้วไม่ถูกนับเป็นการเปลี่ยน แม้ตัวพิมพ์จะต่างกัน", () => {
    const p = planAssignment([room({ Type: "a · type 009", SizeValue: 51 })], types);
    expect(p.assign).toHaveLength(0);
    expect(p.unchanged).toHaveLength(1);
  });
});

describe("แผนที่เลขท้ายห้อง → TYPE (กรอกจากผังชั้น)", () => {
  const map = { A: { "01": "TYPE 002", "02": "TYPE 001" } };

  it("อ่านเลขท้ายห้องได้", () => {
    expect(suffixOf({ Room: "A203" })).toBe("03");
    expect(suffixOf({ Room: "0101" })).toBe("01");
  });

  it("ผังชนะกติกาขนาด — ขนาดเท่ากันสองแบบ ผังชี้ตัวไหนเอาตัวนั้น", () => {
    const a = matchRoomToType(room({ Room: "A101", SizeValue: 26, Type: "Studio" }), types, 0, map);
    const b = matchRoomToType(room({ Room: "A102", SizeValue: 26, Type: "Studio" }), types, 0, map);
    expect(a.type?.type).toBe("TYPE 002");
    expect(b.type?.type).toBe("TYPE 001");
  });

  it("ตำแหน่งที่ยังไม่ได้กรอก ยังใช้กติกาขนาดตามเดิม", () => {
    const m = matchRoomToType(room({ Room: "A105", SizeValue: 37, Type: "1 Bedroom" }), types, 0, map);
    expect(m.type?.type).toBe("TYPE 005");
  });

  it("ผังระบุแบบที่ไม่มีอยู่จริง ต้องไม่เงียบ — บอกเหตุผลและไม่จับคู่", () => {
    const m = matchRoomToType(room({ Room: "A101", SizeValue: 26 }), types, 0, { A: { "01": "TYPE 999" } });
    expect(m.type).toBeNull();
    expect(m.reason).toMatch(/TYPE 999/);
  });

  it("สรุปคำถามเป็น ตึก → เลขท้าย → แบบที่เป็นไปได้ พร้อมจำนวนห้อง", () => {
    const p = planAssignment([
      room({ id: "1", Room: "A101", SizeValue: 26, Type: "Studio" }),
      room({ id: "2", Room: "A201", SizeValue: 26, Type: "Studio" }),
      room({ id: "3", Room: "A102", SizeValue: 26, Type: "Studio" }),
    ], types);
    const q = suffixQuestions(p.ambiguous);
    expect(q).toHaveLength(1);
    expect(q[0].building).toBe("A");
    expect(q[0].rows.map((r) => [r.suffix, r.rooms.length])).toEqual([["01", 2], ["02", 1]]);
    expect(q[0].rows[0].candidates).toEqual(["A · TYPE 001", "A · TYPE 002"]);
  });
});
