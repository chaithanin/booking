import { describe, expect, it } from "vitest";
import { isPasswordGateExempt } from "./passwordChange";

describe("isPasswordGateExempt", () => {
  it("ยอมเฉพาะล็อกอิน / me / เปลี่ยนรหัสผ่าน", () => {
    expect(isPasswordGateExempt("/api/auth/login")).toBe(true);
    expect(isPasswordGateExempt("/api/auth/me")).toBe(true);
    expect(isPasswordGateExempt("/api/auth/change-password")).toBe(true);
    expect(isPasswordGateExempt("/api/auth/change-password/")).toBe(true);
  });
  it("เส้นทางอื่นทั้งหมดถูกบล็อก รวมที่ชื่อคล้ายกัน", () => {
    for (const p of ["/api/rooms", "/api/users", "/api/auth/me/extra", "/api/auth/change-password-now", "/api/auth", "/api/rooms?x=/api/auth/me"]) {
      expect(isPasswordGateExempt(p), p).toBe(false);
    }
  });
});
