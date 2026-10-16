import { describe, expect, it } from "vitest";
import { checkProject } from "./checkProject.mjs";

const planTypes = [
  { building: "D", type: "TYPE 001", sqm: 26 },
  { building: "D", type: "TYPE 009", sqm: 76 },
];
const suffixMap = { D: { "01": "TYPE 001", "12": "TYPE 009" } };
const types = [
  { name: "D · TYPE 001", sqm: 26, standardPrice: 2500000, bathrooms: 1 },
  { name: "D · TYPE 009", sqm: 76, standardPrice: 8180260, bathrooms: 1 },
];
const rooms = [
  { Room: "D101", Building: "D", Type: "D · TYPE 001", SizeValue: 26 },
  { Room: "D112", Building: "D", Type: "D · TYPE 009", SizeValue: 76 },
];
const run = (o = {}) => checkProject({ rooms, types, planTypes, suffixMap, ...o });
const check = (r, name) => r.checks.find((c) => c.name === name);

describe("checkProject", () => {
  it("ข้อมูลครบถ้วนต้องผ่านทุกข้อ", () => {
    const got = run();
    expect(got.problems).toBe(0);
  });

  it("จับขนาดห้องที่ยังไม่ตรงแผ่น", () => {
    const got = run({ rooms: [{ ...rooms[0] }, { ...rooms[1], SizeValue: 62 }] });
    const c = check(got, "ขนาดห้องตรงแผ่น");
    expect(c.ok).toBe(false);
    expect(c.items[0]).toMatch(/D112 62 → 76/);
  });

  it("จับห้องที่หลุดจากแม่แบบ", () => {
    const got = run({ rooms: [...rooms, { Room: "D102", Building: "D", Type: "Studio", SizeValue: 26 }] });
    expect(check(got, "ห้องผูกกับแบบห้องที่มีอยู่จริง").ok).toBe(false);
  });

  it("จับห้องที่ผูกแบบผิดจากผัง แม้แบบนั้นจะมีอยู่จริง", () => {
    const got = run({ rooms: [{ ...rooms[0] }, { ...rooms[1], Type: "D · TYPE 001" }] });
    const c = check(got, "ห้องผูกตรงกับแบบที่ผังกำหนด");
    expect(c.ok).toBe(false);
    expect(c.items[0]).toMatch(/D112/);
  });

  it("จับแบบห้องที่ขนาดไม่ตรงแผ่น", () => {
    const got = run({ types: [types[0], { ...types[1], sqm: 62 }] });
    expect(check(got, "ขนาดของแบบห้องตรงแผ่น").items[0]).toMatch(/62 ≠ แผ่น 76/);
  });

  it("จับแบบห้องที่ยังไม่มีราคาหรือห้องน้ำ", () => {
    const got = run({ types: [types[0], { ...types[1], standardPrice: 0, bathrooms: 0 }] });
    expect(check(got, "แบบห้องมีราคา").ok).toBe(false);
    expect(check(got, "แบบห้องมีจำนวนห้องน้ำ").ok).toBe(false);
  });

  it("จับแบบห้องที่ไม่มีห้องไหนใช้", () => {
    const got = run({ types: [...types, { name: "D · TYPE 099", sqm: 30, standardPrice: 1, bathrooms: 1 }] });
    const c = check(got, "ทุกแบบห้องมีห้องใช้");
    expect(c.ok).toBe(false);
    expect(c.items).toContain("D · TYPE 099");
  });

  it("จับห้องผีที่รหัสยาวผิดรูป", () => {
    const got = run({ rooms: [...rooms, { Room: "D0101", Building: "D", Type: "D · TYPE 001", SizeValue: 26 }] });
    const c = check(got, "รหัสห้องยาวเท่ากันทั้งตึก");
    expect(c.ok).toBe(false);
    expect(c.items[0]).toMatch(/ยาว 5 ตัว/);
  });

  it("ล็อบบี้ไม่ถูกนับเป็นปัญหา", () => {
    const got = run({ rooms: [...rooms, { Room: "DL01", Building: "D", Type: "Lobby", SizeValue: 0 }] });
    expect(got.problems).toBe(0);
  });
});
