import { describe, expect, it } from "vitest";
import { checkProject, type CheckRoom, type CheckType } from "./projectCheck";
import type { PlanReference } from "./loveitPlanData";

const plan: PlanReference = {
  project: "Project LOVEIT",
  types: [
    { building: "D", type: "TYPE 001", sqm: 26 },
    { building: "D", type: "TYPE 009", sqm: 76 },
  ],
  suffixMap: { D: { "01": "TYPE 001", "12": "TYPE 009" } },
};
const types: CheckType[] = [
  { name: "D · TYPE 001", sqm: 26, standardPrice: 2500000, bathrooms: 1, imageUrl: "https://x/d1.jpg" },
  { name: "D · TYPE 009", sqm: 76, standardPrice: 8180260, bathrooms: 1, imageUrl: "https://x/d9.jpg" },
];
const rooms: CheckRoom[] = [
  { Room: "D101", Building: "D", Type: "D · TYPE 001", SizeValue: 26 },
  { Room: "D112", Building: "D", Type: "D · TYPE 009", SizeValue: 76 },
];
const at = (r: ReturnType<typeof checkProject>, k: string) => r.checks.find((c) => c.key === k)!;

describe("checkProject", () => {
  it("ข้อมูลครบถ้วนผ่านทุกข้อ", () => {
    const got = checkProject(rooms, types, plan);
    expect(got.problems).toBe(0);
    expect(got.problemRooms).toEqual([]);
    expect(got.counted).toEqual({ rooms: 2, types: 2, planTypes: 2 });
  });

  it("จับขนาดห้องที่ยังไม่ตรงแผ่น พร้อมบอกว่าห้องไหน", () => {
    const got = checkProject([rooms[0], { ...rooms[1], SizeValue: 62 }], types, plan);
    expect(at(got, "roomSize").ok).toBe(false);
    expect(at(got, "roomSize").items[0]).toMatch(/D112 62 → 76/);
    expect(got.problemRooms[0]).toMatchObject({ room: "D112", building: "D" });
  });

  it("จับแบบห้องที่จำนวนห้องนอนไม่ตรงแผ่น", () => {
    const withBeds: PlanReference = { ...plan, types: [{ building: "D", type: "TYPE 001", sqm: 26, bedrooms: 0 }, { building: "D", type: "TYPE 009", sqm: 76, bedrooms: 2 }] };
    const ok = checkProject(rooms, [{ ...types[0], bedrooms: 0 }, { ...types[1], bedrooms: 2 }], withBeds);
    expect(at(ok, "typeBedrooms").ok).toBe(true);

    // แบบ 2 นอนที่เหลือ 0 คือสิ่งที่เกิดขึ้นจริงเมื่อ PATCH เขียนทับด้วยค่าเริ่มต้น
    const bad = checkProject(rooms, [{ ...types[0], bedrooms: 0 }, { ...types[1], bedrooms: 0 }], withBeds);
    expect(at(bad, "typeBedrooms").ok).toBe(false);
    expect(at(bad, "typeBedrooms").items).toEqual(["D · TYPE 009 0 นอน ≠ แผ่น 2"]);
  });

  it("แผ่นที่ไม่ได้บอกจำนวนห้องนอน ไม่ถือว่าผิด", () => {
    expect(at(checkProject(rooms, types, plan), "typeBedrooms").ok).toBe(true);
  });

  it("จับห้องที่หลุดจากแม่แบบ", () => {
    const got = checkProject([...rooms, { Room: "D102", Building: "D", Type: "Studio", SizeValue: 26 }], types, plan);
    expect(at(got, "roomTemplate").ok).toBe(false);
  });

  it("จับห้องที่ผูกแบบผิดจากผัง แม้แบบนั้นมีอยู่จริง — มองจากหน้าเว็บไม่เห็นเลย", () => {
    const got = checkProject([rooms[0], { ...rooms[1], Type: "D · TYPE 001" }], types, plan);
    expect(at(got, "roomTypeMatchesPlan").ok).toBe(false);
    expect(at(got, "roomTypeMatchesPlan").items[0]).toMatch(/D112/);
  });

  it("จับแบบห้องที่ขนาดไม่ตรงแผ่น / ไม่มีราคา / ไม่มีห้องน้ำ", () => {
    const got = checkProject(rooms, [types[0], { ...types[1], sqm: 62, standardPrice: 0, bathrooms: 0 }], plan);
    expect(at(got, "typeSize").items[0]).toMatch(/62 ≠ แผ่น 76/);
    expect(at(got, "typePrice").ok).toBe(false);
    expect(at(got, "typeBathrooms").ok).toBe(false);
  });

  it("จับแบบห้องที่ยังไม่มีรูป — ถ้าไม่มี หน้าจองจะตกไปใช้ตารางรูปเก่าที่บางตำแหน่งชี้ผิดแบบ", () => {
    const got = checkProject(rooms, [types[0], { ...types[1], imageUrl: "" }], plan);
    expect(at(got, "typeImage").ok).toBe(false);
    expect(at(got, "typeImage").items).toEqual(["D · TYPE 009"]);
  });

  it("ช่องรูปที่มีแต่ช่องว่างถือว่ายังไม่มีรูป", () => {
    const got = checkProject(rooms, [types[0], { ...types[1], imageUrl: "   " }], plan);
    expect(at(got, "typeImage").ok).toBe(false);
  });

  it("จับแบบห้องที่ไม่มีห้องไหนใช้", () => {
    const got = checkProject(rooms, [...types, { name: "D · TYPE 099", sqm: 30, standardPrice: 1, bathrooms: 1, imageUrl: "https://x/d99.jpg" }], plan);
    expect(at(got, "typeUsed").items).toContain("D · TYPE 099");
  });

  it("จับห้องผีที่รหัสยาวผิดรูป และคืนรหัสห้องนั้นมาด้วย", () => {
    const ghost = { Room: "D0101", Building: "D", Type: "D · TYPE 001", SizeValue: 26 };
    const got = checkProject([...rooms, ghost], types, plan);
    expect(at(got, "roomCodeShape").ok).toBe(false);
    expect(got.problemRooms.some((p) => p.room === "D0101")).toBe(true);
  });

  it("ล็อบบี้ไม่ถูกนับเป็นปัญหา", () => {
    const got = checkProject([...rooms, { Room: "DL01", Building: "D", Type: "Lobby", SizeValue: 0 }], types, plan);
    expect(got.problems).toBe(0);
  });

  it("โครงการที่ไม่มีแผ่นอ้างอิง ข้อที่ต้องใช้แผ่นต้องไม่ฟ้องว่าผิด", () => {
    const got = checkProject(rooms, types, null);
    expect(at(got, "roomSize").ok).toBe(true);
    expect(at(got, "roomSize").detail).toMatch(/ยังไม่มีแผ่นอ้างอิง/);
    expect(at(got, "roomTypeMatchesPlan").ok).toBe(true);
    expect(got.problems).toBe(0);
  });

  it("ตำแหน่งที่ไม่มีในผัง (เช่นชั้นที่ผังไม่ครอบคลุม) ไม่ถูกนับว่าผิด", () => {
    const got = checkProject([{ Room: "D199", Building: "D", Type: "D · TYPE 001", SizeValue: 99 }], types, plan);
    expect(at(got, "roomSize").ok).toBe(true);
    expect(at(got, "roomTypeMatchesPlan").ok).toBe(true);
  });

  it("รายการที่ไม่ผ่านถูกตัดให้สั้น ไม่ส่งมาเป็นพันบรรทัด", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ Room: `D${String(i).padStart(3, "0")}`, Building: "D", Type: "ไม่มีแบบ", SizeValue: 26 }));
    const got = checkProject(many, types, plan);
    expect(at(got, "roomTemplate").items.length).toBe(25);
    expect(at(got, "roomTemplate").detail).toMatch(/60 ห้อง/);
  });
});
