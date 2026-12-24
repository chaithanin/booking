import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { signToken } from "../auth";
import { PERMISSION_TEMPLATES } from "../../src/services/userPermission";
import { usersRouter } from "./users";

/** POST /api/users กับบทบาท (permissionTemplate) — ทดสอบผ่านเส้นทางจริง */
let server: Server;
let base = "";
let caller: { isAdmin: boolean; functions: Record<string, boolean> };
const token = () => signToken({ uid: "caller", name: "Caller", isAdmin: caller.isAdmin, isAgency: false });
const create = (body: Record<string, unknown>) =>
  fetch(`${base}/api/users`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: JSON.stringify({ id: "new.u", name: "New U", password: "Initial-Pass-1", mustChangePassword: true, ...body }) });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(usersRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  caller = { isAdmin: false, functions: { "admin.users": true, "admin.permissions": true } };
  vi.mocked(prisma.user.findUnique).mockReset().mockImplementation((async (a: any) => (a.where.id === "caller" ? { isAdmin: caller.isAdmin } : null)) as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockImplementation((async () => ({ functions: caller.functions })) as any);
  vi.mocked(prisma.user.create).mockReset().mockImplementation((async (a: any) => ({ id: a.data.id, name: a.data.name, isAdmin: false, isAgency: false, agencyCode: null, mustChangePassword: true })) as any);
});

describe("POST /api/users กับ permissionTemplate", () => {
  it("ตั้งบทบาท Sales พร้อมสร้างบัญชี: เขียนสิทธิ์ของ template ลงบัญชีนั้น โครงการว่าง (ไม่จำกัด)", async () => {
    const r = await create({ permissionTemplate: "Sales" });
    expect(r.status).toBe(201);
    const data = vi.mocked(prisma.user.create).mock.calls[0][0].data as any;
    expect(data.mustChangePassword).toBe(true);
    expect(data.permission.create.projects).toEqual({});
    expect(data.permission.create.functions).toEqual(PERMISSION_TEMPLATES["Sales"].functions);
    expect(Object.keys(data.permission.create.functions).some((k) => k.startsWith("admin."))).toBe(false);
  });

  it("ไม่ใส่บทบาท = บัญชีเปล่า ไม่มีสิทธิ์ (พฤติกรรมเดิม)", async () => {
    const r = await create({});
    expect(r.status).toBe(201);
    expect((vi.mocked(prisma.user.create).mock.calls[0][0].data as any).permission).toBeUndefined();
  });

  it("ชื่อบทบาทไม่รู้จัก → 400 ไม่สร้างบัญชี (รวมชื่อที่เป็นคุณสมบัติของ Object)", async () => {
    expect((await create({ permissionTemplate: "Nope" })).status).toBe(400);
    expect((await create({ permissionTemplate: "constructor" })).status).toBe(400);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("มีแค่ admin.users ไม่มี admin.permissions → ตั้งบทบาทไม่ได้ (403) แต่สร้างบัญชีเปล่าได้", async () => {
    caller.functions = { "admin.users": true };
    expect((await create({ permissionTemplate: "Sales" })).status).toBe(403);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect((await create({})).status).toBe(201);
  });

  it("บทบาทที่มีฟังก์ชัน Administration (Admin) ให้ได้เฉพาะ Admin จริง", async () => {
    expect((await create({ permissionTemplate: "Admin" })).status).toBe(403);
    expect(prisma.user.create).not.toHaveBeenCalled();
    caller.isAdmin = true;
    expect((await create({ permissionTemplate: "Admin" })).status).toBe(201);
  });
});
