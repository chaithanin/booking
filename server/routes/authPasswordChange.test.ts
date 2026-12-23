import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { hashPassword, requirePasswordChange, verifyPassword } from "../auth";
import { sessionStateCache } from "../lib/singleSession";
import { authRouter } from "./auth";

/** บังคับเปลี่ยนรหัสผ่านครั้งแรก — ทดสอบผ่านเส้นทางจริง (express + fetch): ล็อกอินได้ แต่ API อื่นถูกบล็อกจนกว่าจะเปลี่ยนรหัส */
let server: Server;
let base = "";
// สถานะของ "ฐานข้อมูล" จำลอง — เปลี่ยนตามที่ route เขียนจริง
let db: { passwordHash: string; mustChangePassword: boolean };

const post = (path: string, body: unknown, token?: string) =>
  fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path: string, token: string) => fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(requirePasswordChange);
  app.use(authRouter);
  app.get("/api/ping", (_req, res) => res.json({ ok: true }));
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  db = { passwordHash: hashPassword("Initial-Pass-1"), mustChangePassword: true };
  sessionStateCache.invalidate("watcharapong.k");
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockResolvedValue(null);
  vi.mocked(prisma.user.findFirst).mockReset();
  vi.mocked(prisma.user.findUnique).mockReset().mockImplementation((async (a: any) =>
    a.select
      ? { activeSessionId: null, mustChangePassword: db.mustChangePassword, permission: null }
      : { id: "watcharapong.k", name: "Watcharapong Karkunsuk", passwordHash: db.passwordHash, isAdmin: false, isAgency: false, agencyCode: null, activeSessionId: null, mustChangePassword: db.mustChangePassword }) as any);
  vi.mocked(prisma.user.update).mockReset().mockImplementation((async (a: any) => { db = { ...db, ...a.data }; return {}; }) as any);
});

describe("บังคับเปลี่ยนรหัสผ่านครั้งแรก", () => {
  const login = async () => (await (await post("/api/auth/login", { username: "watcharapong.k", password: "Initial-Pass-1" })).json()) as any;

  it("ล็อกอินด้วยรหัสเริ่มต้นได้ และตอบว่าต้องเปลี่ยนรหัส", async () => {
    const r = await login();
    expect(r.token).toBeTruthy();
    expect(r.user.mustChangePassword).toBe(true);
  });

  it("API อื่นถูกปฏิเสธ 403 PASSWORD_CHANGE_REQUIRED แต่ /api/auth/me ผ่านและบอกธง", async () => {
    const { token } = await login();
    const blocked = await get("/api/ping", token);
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as any).code).toBe("PASSWORD_CHANGE_REQUIRED");
    const me = await get("/api/auth/me", token);
    expect(me.status).toBe(200);
    expect(((await me.json()) as any).user.mustChangePassword).toBe(true);
  });

  it("เปลี่ยนรหัสสำเร็จ → ล้างธงและเรียก API อื่นได้ทันที แม้ก่อนหน้านี้แคชไว้ว่าต้องเปลี่ยน", async () => {
    const { token } = await login();
    expect((await get("/api/ping", token)).status).toBe(403); // แคชสถานะ "ต้องเปลี่ยน"
    const changed = await post("/api/auth/change-password", { currentPassword: "Initial-Pass-1", newPassword: "My-new-pass-1" }, token);
    expect(changed.status).toBe(200);
    expect(db.mustChangePassword).toBe(false);
    expect(verifyPassword("My-new-pass-1", db.passwordHash)).toBe(true);
    expect((await get("/api/ping", token)).status).toBe(200);
  });

  it("รหัสผ่านเดิมผิด → ยังเปลี่ยนไม่ได้ ธงยังอยู่ และยังถูกบล็อก", async () => {
    const { token } = await login();
    const bad = await post("/api/auth/change-password", { currentPassword: "wrong-password", newPassword: "My-new-pass-1" }, token);
    expect(bad.status).toBe(400);
    expect(db.mustChangePassword).toBe(true);
    expect((await get("/api/ping", token)).status).toBe(403);
  });

  it("ใช้รหัสเริ่มต้นเป็นรหัสใหม่ไม่ได้", async () => {
    const { token } = await login();
    const same = await post("/api/auth/change-password", { currentPassword: "Initial-Pass-1", newPassword: "Initial-Pass-1" }, token);
    expect(same.status).toBe(400);
    expect(db.mustChangePassword).toBe(true);
  });

  it("บัญชีปกติ (ไม่มีธง) ไม่ถูกบล็อก", async () => {
    db.mustChangePassword = false;
    const { token } = await login();
    expect((await get("/api/ping", token)).status).toBe(200);
  });
});
