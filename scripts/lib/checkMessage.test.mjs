import { describe, expect, it } from "vitest";
import { clip, formatCheckMessage, LINE_TEXT_LIMIT } from "./checkMessage.mjs";

const pass = { project: "A", problems: 0, checks: [{ name: "x", ok: true, detail: "ok", items: [] }] };
const fail = {
  project: "Project LOVEIT",
  problems: 1,
  checks: [
    { name: "ขนาดห้องตรงแผ่น", ok: false, detail: "ยังไม่ตรง 2 ห้อง", items: ["A819 36 → 30", "A820 36 → 30"] },
    { name: "แบบห้องมีรูป", ok: true, detail: "ยังไม่มีรูป 0 แบบ", items: [] },
  ],
};

describe("formatCheckMessage", () => {
  it("ผ่านครบ = ไม่ส่งอะไร ไม่งั้นคนจะเลิกอ่านภายในเดือนเดียว", () => {
    expect(formatCheckMessage([pass])).toBeNull();
  });

  it("สั่ง always ไว้ทดสอบว่าต่อ LINE ติดไหม", () => {
    expect(formatCheckMessage([pass], { always: true })).toMatch(/ผ่านครบ/);
  });

  it("มีข้อไม่ผ่าน = บอกโครงการ ข้อที่ไม่ผ่าน และตัวอย่าง", () => {
    const msg = formatCheckMessage([fail]);
    expect(msg).toMatch(/Project LOVEIT/);
    expect(msg).toMatch(/ขนาดห้องตรงแผ่น/);
    expect(msg).toMatch(/A819/);
  });

  it("ข้อที่ผ่านไม่ถูกยกมา — ข้อความต้องสั้นพอที่คนจะอ่านจบ", () => {
    expect(formatCheckMessage([fail])).not.toMatch(/แบบห้องมีรูป/);
  });

  it("ยกตัวอย่างไม่เกิน 5 รายการ แล้วบอกว่าเหลืออีกเท่าไร", () => {
    const many = { ...fail, checks: [{ name: "n", ok: false, detail: "d", items: Array.from({ length: 12 }, (_, i) => `R${i}`) }] };
    const msg = formatCheckMessage([many]);
    expect(msg).toMatch(/อีก 7 รายการ/);
    expect(msg).not.toMatch(/R9/);
  });

  it("หลายโครงการรวมในข้อความเดียว และนับเฉพาะที่มีปัญหา", () => {
    const msg = formatCheckMessage([pass, fail]);
    expect(msg).toMatch(/พบปัญหา 1 โครงการ/);
  });

  it("ไม่มีผลเลยคืน null ไม่ใช่ข้อความว่าง", () => {
    for (const v of [[], null, undefined]) expect(formatCheckMessage(v), String(v)).toBeNull();
  });
});

describe("clip", () => {
  it("ข้อความยาวเกินโควตาของ LINE ถูกตัดพร้อมบอกว่าตัด", () => {
    const got = clip("ก".repeat(LINE_TEXT_LIMIT + 500));
    expect(got.length).toBeLessThanOrEqual(LINE_TEXT_LIMIT);
    expect(got).toMatch(/ตัดข้อความ/);
  });

  it("ข้อความสั้นไม่ถูกแตะ", () => {
    expect(clip("สั้น")).toBe("สั้น");
  });
});
