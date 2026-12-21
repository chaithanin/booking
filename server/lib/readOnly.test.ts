import { describe, expect, it } from "vitest";
import { READ_ONLY_FUNCTION, hasReadOnlyFlag, isReadOnlyBlocked } from "./readOnly";

describe("isReadOnlyBlocked", () => {
  it("ปล่อยผ่านทุก method ที่อ่านอย่างเดียว", () => {
    for (const m of ["GET", "HEAD", "OPTIONS", "get", "head"]) {
      expect(isReadOnlyBlocked(m, "/api/rooms")).toBe(false);
    }
  });

  it("บล็อกทุก method ที่เขียนข้อมูล", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(isReadOnlyBlocked(m, "/api/rooms/A101")).toBe(true);
    }
  });

  it("ยังเข้าสู่ระบบและเปลี่ยนรหัสผ่านของตัวเองได้", () => {
    expect(isReadOnlyBlocked("POST", "/api/auth/login")).toBe(false);
    expect(isReadOnlyBlocked("POST", "/api/auth/logout")).toBe(false);
    expect(isReadOnlyBlocked("POST", "/api/auth/change-password")).toBe(false);
    expect(isReadOnlyBlocked("POST", "/api/auth/change-password/")).toBe(false);
  });

  it("ยังแจ้ง audit การดาวน์โหลดของตัวเองได้ แต่เส้นทางอื่นใต้ /api/audit ยังถูกบล็อก", () => {
    expect(isReadOnlyBlocked("POST", "/api/audit/download")).toBe(false);
    expect(isReadOnlyBlocked("POST", "/api/audit/download/")).toBe(false);
    expect(isReadOnlyBlocked("POST", "/api/audit/download/x")).toBe(true);
  });

  it("ไม่หลุดจากเส้นทางที่แค่ขึ้นต้นเหมือนกัน", () => {
    expect(isReadOnlyBlocked("POST", "/api/auth/login/steal")).toBe(true);
    expect(isReadOnlyBlocked("DELETE", "/api/users/u1")).toBe(true);
  });

  it("รับค่าที่ไม่ใช่ string ได้โดยไม่ระเบิด", () => {
    expect(isReadOnlyBlocked(undefined as unknown as string, "/api/rooms")).toBe(true);
    expect(isReadOnlyBlocked("GET", undefined as unknown as string)).toBe(false);
  });
});

describe("hasReadOnlyFlag", () => {
  it("true เฉพาะเมื่อคีย์เป็น true จริง ๆ", () => {
    expect(hasReadOnlyFlag({ [READ_ONLY_FUNCTION]: true })).toBe(true);
    expect(hasReadOnlyFlag({ [READ_ONLY_FUNCTION]: false })).toBe(false);
    expect(hasReadOnlyFlag({ [READ_ONLY_FUNCTION]: "true" })).toBe(false);
    expect(hasReadOnlyFlag({ "room.edit": true })).toBe(false);
    expect(hasReadOnlyFlag(null)).toBe(false);
    expect(hasReadOnlyFlag(undefined)).toBe(false);
  });
});
