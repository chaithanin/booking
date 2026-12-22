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
import { enforceSingleDevice, hashPassword, readToken } from "../auth";
import { SINGLE_DEVICE_FUNCTION } from "../lib/singleSession";
import { authRouter } from "./auth";

/** ทดสอบการออก token ตอนล็อกอินผ่านเส้นทางจริง (express + fetch) ไม่ใช่แค่ฟังก์ชันย่อย */
let server: Server;
let base = "";
const userRow = (o: Record<string, unknown> = {}) => ({ id: "alice", name: "Alice", passwordHash: hashPassword("secret-123"), isAdmin: false, isAgency: false, agencyCode: null, activeSessionId: null, ...o });
const login = async (username = "alice", password = "secret-123") => {
  const r = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
  return { status: r.status, body: (await r.json()) as any };
};

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(enforceSingleDevice);
  app.use(authRouter);
  app.get("/api/ping", (_req, res) => res.json({ ok: true }));
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  vi.mocked(prisma.user.findUnique).mockReset();
  vi.mocked(prisma.user.findFirst).mockReset();
  vi.mocked(prisma.user.update).mockReset().mockResolvedValue({} as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset();
});

describe("POST /api/auth/login กับล็อกอินได้ทีละเครื่อง", () => {
  it("บัญชีที่ไม่เปิดธง: token ไม่มี sid และไม่เขียน activeSessionId", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(userRow() as any);
    vi.mocked(prisma.userPermission.findUnique).mockResolvedValue({ functions: {} } as any);
    const r = await login();
    expect(r.status).toBe(200);
    expect(readToken(r.body.token)?.sid).toBeUndefined();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("บัญชีที่เปิดธง: ออก sid ใหม่ เก็บลงฐานข้อมูล และฝังใน token ตัวเดียวกัน", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(userRow() as any);
    vi.mocked(prisma.userPermission.findUnique).mockResolvedValue({ functions: { [SINGLE_DEVICE_FUNCTION]: true } } as any);
    const r = await login();
    expect(r.status).toBe(200);
    const sid = readToken(r.body.token)?.sid;
    expect(sid).toBeTruthy();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "alice" }, data: { activeSessionId: sid } });
  });

  it("ล็อกอินสองครั้ง ได้ sid คนละค่า และ token ของครั้งแรกถูกปฏิเสธเมื่อครั้งที่สองเป็นเซสชันปัจจุบัน", async () => {
    let active: string | null = null;
    vi.mocked(prisma.userPermission.findUnique).mockResolvedValue({ functions: { [SINGLE_DEVICE_FUNCTION]: true } } as any);
    vi.mocked(prisma.user.findUnique).mockImplementation((async (a: any) =>
      a.select ? { activeSessionId: active, permission: { functions: { [SINGLE_DEVICE_FUNCTION]: true } } } : userRow({ activeSessionId: active })) as any);
    vi.mocked(prisma.user.update).mockImplementation((async (a: any) => { active = a.data.activeSessionId; return {}; }) as any);

    const first = await login();
    const second = await login();
    expect(readToken(first.body.token)?.sid).not.toBe(readToken(second.body.token)?.sid);

    const ping = (token: string) => fetch(`${base}/api/ping`, { headers: { Authorization: `Bearer ${token}` } });
    const oldDevice = await ping(first.body.token);
    expect(oldDevice.status).toBe(401);
    expect(((await oldDevice.json()) as any).code).toBe("SESSION_REPLACED");
    expect((await ping(second.body.token)).status).toBe(200);
  });

  it("รหัสผ่านผิดไม่แตะเซสชันของเครื่องที่ล็อกอินอยู่", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(userRow({ activeSessionId: "CURRENT" }) as any);
    const r = await login("alice", "wrong-password");
    expect(r.status).toBe(401);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("บันทึก sid ไม่สำเร็จ ต้องไม่ออก token (กันสองเครื่องใช้ได้พร้อมกัน)", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(userRow() as any);
    vi.mocked(prisma.userPermission.findUnique).mockResolvedValue({ functions: { [SINGLE_DEVICE_FUNCTION]: true } } as any);
    vi.mocked(prisma.user.update).mockRejectedValue(new Error("db down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "alice", password: "secret-123" }) });
    spy.mockRestore();
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect(((await r.json().catch(() => ({}))) as any).token).toBeUndefined();
  });
});
