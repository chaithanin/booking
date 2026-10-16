import { describe, expect, it } from "vitest";
import { credentialProblem, isPlaceholder, looksLikeJwt, mangoCredentialProblem } from "./bookingAuth.mjs";

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1aWQiOiJhZG1pbiJ9.s1gn4tur3-_xyz";

describe("isPlaceholder", () => {
  it("จับค่าที่คัดลอกจากคู่มือมาตรงๆ", () => {
    for (const v of ["<token>", "<user>", "[token]", "{password}", "…", "...", "xxxx", "your-token", "CHANGE_ME", "password"]) {
      expect(isPlaceholder(v), v).toBe(true);
    }
  });

  it("ว่างหรือมีแต่ช่องว่างถือเป็นไม่ได้ใส่", () => {
    expect(isPlaceholder("")).toBe(true);
    expect(isPlaceholder("   ")).toBe(true);
    expect(isPlaceholder(undefined)).toBe(true);
  });

  it("ค่าจริงต้องไม่ถูกจับผิด", () => {
    for (const v of [JWT, "it_manager_ctn", "Xx9!kQ2mPz"]) expect(isPlaceholder(v), v).toBe(false);
  });
});

describe("looksLikeJwt", () => {
  it("โทเค็นของระบบเป็น JWT สามส่วน", () => {
    expect(looksLikeJwt(JWT)).toBe(true);
  });

  it("ไม่ใช่สามส่วน = ไม่ผ่าน", () => {
    for (const v of ["<token>", "abc", "a.b", "a.b.c.d", "a.b.c!", ""]) expect(looksLikeJwt(v), v).toBe(false);
  });
});

describe("credentialProblem", () => {
  it("โทเค็นจริงผ่าน", () => {
    expect(credentialProblem({ token: JWT })).toBeNull();
  });

  it("บอกตรงๆ ว่ายังเป็นค่าตัวอย่าง ไม่ใช่ปล่อยให้ไปเจอ 401", () => {
    const msg = credentialProblem({ token: "<token>" });
    expect(msg).toMatch(/ค่าตัวอย่าง/);
    expect(msg).toMatch(/app_token/); // บอกวิธีหาโทเค็นจริงไว้ในข้อความเลย
  });

  it("โทเค็นที่คัดลอกมาไม่ครบบอกว่ารูปแบบไม่ใช่ และไม่เผยโทเค็นออกมา", () => {
    const msg = credentialProblem({ token: "eyJhbGciOiJIUzI1NiJ9" });
    expect(msg).toMatch(/สามส่วน/);
    expect(msg).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });

  it("ไม่ใส่อะไรเลยบอกให้ใส่อย่างใดอย่างหนึ่ง", () => {
    expect(credentialProblem({})).toMatch(/BOOKING_TOKEN หรือ BOOKING_USER/);
  });

  it("ใส่ user แต่ลืม password", () => {
    expect(credentialProblem({ user: "it_manager_ctn" })).toMatch(/BOOKING_PASSWORD/);
  });

  it("user/password ที่ยังเป็นค่าตัวอย่างไม่ถูกส่งไปเดารหัส", () => {
    expect(credentialProblem({ user: "<user>", password: "<password>" })).toMatch(/จำกัดจำนวนครั้ง/);
  });

  it("รหัสผ่านจริงไม่ถูกใส่ลงในข้อความแจ้งเตือน", () => {
    const msg = credentialProblem({ user: "<user>", password: "Xx9!kQ2mPz" });
    expect(msg).not.toContain("Xx9!kQ2mPz");
  });

  it("user/password จริงผ่าน", () => {
    expect(credentialProblem({ user: "it_manager_ctn", password: "Xx9!kQ2mPz" })).toBeNull();
  });

  it("มีโทเค็นแล้วไม่สนใจ user/password", () => {
    expect(credentialProblem({ token: JWT, user: "<user>", password: "<password>" })).toBeNull();
  });
});

describe("mangoCredentialProblem", () => {
  it("บัญชีจริงผ่าน", () => {
    expect(mangoCredentialProblem({ user: "mango_sync", password: "Xx9!kQ2mPz" })).toBeNull();
  });

  it("ค่าตัวอย่างถูกจับก่อนยิงไป Mango", () => {
    const msg = mangoCredentialProblem({ user: "<ผู้ใช้ Mango>", password: "<รหัส Mango>" });
    expect(msg).toMatch(/ค่าตัวอย่าง/);
    expect(msg).toMatch(/mango-sync-user/); // บอกที่เก็บบัญชีจริงไว้ด้วย
  });

  it("ขาดตัวใดตัวหนึ่งบอกชื่อตัวแปรที่ขาด", () => {
    expect(mangoCredentialProblem({ user: "mango_sync" })).toMatch(/MANGO_PASS/);
    expect(mangoCredentialProblem({})).toMatch(/MANGO_USER \/ MANGO_PASS/);
  });

  it("ไม่เผยรหัสผ่านในข้อความ", () => {
    expect(mangoCredentialProblem({ user: "<u>", password: "Xx9!kQ2mPz" })).not.toContain("Xx9!kQ2mPz");
  });
});
