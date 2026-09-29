import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, verifyPassword } from "../auth";
import { randomBytes, scryptSync } from "node:crypto";

/** รูปแบบเดิมก่อนเพิ่มต้นทุน: <salt>:<hash> ที่ N เริ่มต้นของ Node (16384) */
const legacyHash = (password: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
};

describe("password hashing", () => {
  it("ตรวจรหัสที่เข้ารหัสด้วยรูปแบบใหม่ได้", () => {
    const stored = hashPassword("correct horse battery");
    expect(verifyPassword("correct horse battery", stored)).toBe(true);
    expect(verifyPassword("wrong", stored)).toBe(false);
  });

  it("รหัสผ่านเดิมในฐานข้อมูลยังใช้ล็อกอินได้ — ห้ามล็อกผู้ใช้ออกจากระบบ", () => {
    const stored = legacyHash("old password");
    expect(verifyPassword("old password", stored)).toBe(true);
    expect(verifyPassword("nope", stored)).toBe(false);
  });

  it("ค่าที่ไม่ใช่ hash ไม่ทำให้ระเบิดและไม่ผ่าน", () => {
    for (const bad of ["", "not-a-hash", "abc:def", "0$x:y", "99999$:", ":"]) {
      expect(verifyPassword("x", bad), bad).toBe(false);
    }
    expect(verifyPassword("x", null)).toBe(false);
    expect(verifyPassword("x", undefined)).toBe(false);
  });

  it("salt ต่างกันทุกครั้ง", () => {
    expect(hashPassword("same")).not.toBe(hashPassword("same"));
  });

  it("บอกได้ว่ารหัสไหนยังใช้ต้นทุนแบบเก่า (ไว้อัปเกรดตอนล็อกอิน)", () => {
    expect(needsRehash(legacyHash("old"))).toBe(true);
    expect(needsRehash(hashPassword("new"))).toBe(false);
    expect(needsRehash("")).toBe(false);
  });
});
