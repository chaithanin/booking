import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const prisma: any = {
    user: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma));
  return { prisma };
});

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { signToken } from "../auth";
import { usersRouter } from "./users";

/** ข้อมูลติดต่อของผู้ใช้ (ชื่อเอเจนซี่ / เบอร์โทร / อีเมล) — ทดสอบผ่านเส้นทางจริง */
let server: Server;
let base = "";
let caller: { isAdmin: boolean; functions: Record<string, boolean> };
const token = () => signToken({ uid: "caller", name: "Caller", isAdmin: caller.isAdmin, isAgency: false });
const call = (method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: body === undefined ? undefined : JSON.stringify(body) });

const stored = { id: "sunrise", name: "Sunrise", isAdmin: false, isAgency: true, agencyCode: "AG-1", avatar: null, agencyName: "Sunrise Property Co., Ltd.", phone: "081-234-5678", email: "ops@sunrise.example" };

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(usersRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  caller = { isAdmin: false, functions: { "admin.users": true } };
  vi.mocked(prisma.user.findUnique).mockReset().mockImplementation((async (a: any) => (a.where.id === "caller" ? { isAdmin: caller.isAdmin } : a.where.id === "sunrise" ? stored : null)) as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockImplementation((async () => ({ functions: caller.functions })) as any);
  vi.mocked(prisma.user.findMany).mockReset().mockResolvedValue([stored] as any);
  vi.mocked(prisma.user.create).mockReset().mockImplementation((async (a: any) => ({ ...stored, ...a.data })) as any);
  vi.mocked(prisma.user.update).mockReset().mockResolvedValue({} as any);
  vi.mocked(prisma.user.deleteMany).mockReset().mockResolvedValue({} as any);
});

describe("POST /api/users กับข้อมูลติดต่อ", () => {
  it("บันทึกชื่อเอเจนซี่/เบอร์/อีเมลที่ตรวจและจัดรูปแล้ว และคืนค่าให้ผู้เรียก", async () => {
    const r = await call("POST", "/api/users", { id: "new.agency", name: "New", password: "Initial-Pass-1", isAgency: true, agencyName: "  Sunrise   Property ", phone: "02-123-4567 ต่อ 102", email: " Ops@Sunrise.Example " });
    expect(r.status).toBe(201);
    const data = vi.mocked(prisma.user.create).mock.calls[0][0].data as any;
    expect(data).toMatchObject({ agencyName: "Sunrise Property", phone: "02-123-4567 ต่อ 102", email: "ops@sunrise.example" });
    const body = await r.json();
    expect(body.data).toMatchObject({ agencyName: "Sunrise Property", phone: "02-123-4567 ต่อ 102", email: "ops@sunrise.example" });
  });

  it("ไม่ใส่ข้อมูลติดต่อ = สร้างได้ตามเดิม (ทุกช่องไม่บังคับ)", async () => {
    const r = await call("POST", "/api/users", { id: "plain", name: "Plain", password: "Initial-Pass-1" });
    expect(r.status).toBe(201);
    const data = vi.mocked(prisma.user.create).mock.calls[0][0].data as any;
    expect(data.agencyName).toBeUndefined();
    expect(data.phone).toBeUndefined();
    expect(data.email).toBeUndefined();
  });

  it("เบอร์หรืออีเมลผิดรูปแบบ → 400 และไม่สร้างบัญชี", async () => {
    expect((await call("POST", "/api/users", { id: "a", name: "A", password: "Initial-Pass-1", phone: "call me" })).status).toBe(400);
    expect((await call("POST", "/api/users", { id: "a", name: "A", password: "Initial-Pass-1", email: "not-an-email" })).status).toBe(400);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});

const full = { agencyName: "Blue Ocean", phone: "02-123-4567", email: "ops@blueocean.example" };

describe("บัญชี Agency ต้องมีข้อมูลติดต่อครบ — POST", () => {
  it("สร้าง Agency โดยไม่มีข้อมูลติดต่อ → 400 บอกช่องที่ขาด และไม่สร้างบัญชี", async () => {
    const r = await call("POST", "/api/users", { id: "ag1", name: "Ag", password: "Initial-Pass-1", isAgency: true });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/Agency name, Telephone number, Email/);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
  it("ขาดแค่บางช่อง → 400 บอกเฉพาะช่องที่ขาด", async () => {
    const r = await call("POST", "/api/users", { id: "ag1", name: "Ag", password: "Initial-Pass-1", isAgency: true, agencyName: "Blue", phone: "02-123-4567" });
    expect(r.status).toBe(400);
    const msg = (await r.json()).error as string;
    expect(msg).toContain("missing: Email");
    expect(msg).not.toContain("missing: Agency name");
  });
  it("ช่องที่เป็นแค่ช่องว่างนับว่าไม่ได้กรอก", async () => {
    expect((await call("POST", "/api/users", { id: "ag1", name: "Ag", password: "Initial-Pass-1", isAgency: true, ...full, phone: "   " })).status).toBe(400);
  });
  it("Agency ที่กรอกครบ → สร้างได้", async () => {
    expect((await call("POST", "/api/users", { id: "ag1", name: "Ag", password: "Initial-Pass-1", isAgency: true, ...full })).status).toBe(201);
  });
  it("พนักงาน (ไม่ใช่ Agency) ไม่บังคับเหมือนเดิม", async () => {
    expect((await call("POST", "/api/users", { id: "staff1", name: "Staff", password: "Initial-Pass-1" })).status).toBe(201);
  });
});

describe("บัญชี Agency ต้องมีข้อมูลติดต่อครบ — PUT (แทนที่ทั้งชุด)", () => {
  const legacy = { ...stored, id: "legacy", agencyName: null, phone: null, email: null }; // Agency เก่าที่ยังไม่มีข้อมูล
  beforeEach(() => { vi.mocked(prisma.user.findMany).mockResolvedValue([stored, legacy] as any); });

  it("เพิ่ม Agency ใหม่ที่ข้อมูลไม่ครบ → 400 ทั้งคำขอ ไม่เขียนอะไร", async () => {
    const r = await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", isAgency: true }, { id: "ag2", name: "New", isAgency: true, password: "Initial-Pass-1" }] });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/ag2/);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
  it("เปลี่ยนพนักงานเป็น Agency โดยไม่มีข้อมูลติดต่อ → 400", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ ...stored, id: "staff", isAgency: false, agencyName: null, phone: null, email: null }] as any);
    expect((await call("PUT", "/api/users", { users: [{ id: "staff", name: "Staff", isAgency: true }] })).status).toBe(400);
  });
  it("แก้ข้อมูลติดต่อของ Agency ให้ว่าง (ล้างช่อง) → 400", async () => {
    expect((await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", isAgency: true, phone: "" }] })).status).toBe(400);
  });
  it("Agency เก่าที่ยังไม่มีข้อมูลและไม่ได้ถูกแตะ ไม่ทำให้การบันทึกบัญชีอื่นล้ม", async () => {
    const r = await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise 2", isAgency: true }, { id: "legacy", name: "Legacy", isAgency: true, agencyName: "", phone: "", email: "" }] });
    expect(r.status).toBe(200);
  });
  it("แต่ถ้าแก้ Agency เก่านั้นแล้วกรอกไม่ครบ → 400 กรอกครบ → ผ่าน", async () => {
    expect((await call("PUT", "/api/users", { users: [{ id: "legacy", name: "Legacy", isAgency: true, agencyName: "Blue" }] })).status).toBe(400);
    expect((await call("PUT", "/api/users", { users: [{ id: "legacy", name: "Legacy", isAgency: true, ...full }] })).status).toBe(200);
  });
  it("Admin ที่ติดธง Agency ไม่ถูกบังคับ", async () => {
    caller.isAdmin = true;
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ ...stored, id: "boss", isAdmin: true, isAgency: true, agencyName: null, phone: null, email: null }] as any);
    expect((await call("PUT", "/api/users", { users: [{ id: "boss", name: "Boss", isAdmin: true, isAgency: true, agencyName: "x" }] })).status).toBe(200);
  });
});

describe("GET /api/users — ข้อมูลติดต่อเป็นข้อมูลส่วนบุคคล", () => {
  it("ผู้ที่มี admin.users เห็นข้อมูลติดต่อ", async () => {
    const rows = (await (await call("GET", "/api/users")).json()).data;
    expect(rows[0]).toMatchObject({ agencyName: stored.agencyName, phone: stored.phone, email: stored.email });
  });
  it("มีแค่ admin.permissions ไม่เห็นข้อมูลติดต่อ (แต่ยังเห็นรหัสเอเจนซี่เหมือนเดิม)", async () => {
    caller.functions = { "admin.permissions": true };
    const row = (await (await call("GET", "/api/users")).json()).data[0];
    expect(row).not.toHaveProperty("agencyName");
    expect(row).not.toHaveProperty("phone");
    expect(row).not.toHaveProperty("email");
    expect(row.agencyCode).toBe("AG-1");
  });
  it("ผู้ใช้ทั่วไปไม่เห็นข้อมูลติดต่อ", async () => {
    caller.functions = {};
    const row = (await (await call("GET", "/api/users")).json()).data[0];
    for (const k of ["agencyName", "phone", "email", "agencyCode", "avatar"]) expect(row).not.toHaveProperty(k);
  });
});

describe("PUT /api/users (แทนที่ทั้งชุด) กับข้อมูลติดต่อ", () => {
  it("ไม่ส่งข้อมูลติดต่อมา = ไม่แตะค่าเดิม", async () => {
    const r = await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", isAgency: true }] });
    expect(r.status).toBe(200);
    const data = vi.mocked(prisma.user.update).mock.calls[0][0].data as any;
    expect(data).not.toHaveProperty("agencyName");
    expect(data).not.toHaveProperty("phone");
    expect(data).not.toHaveProperty("email");
  });
  it("ส่งมา = อัปเดต, ส่งค่าว่าง = ล้างเป็น null", async () => {
    // บัญชีที่ไม่ใช่ Agency ล้างช่องได้ (Agency ต้องกรอกครบ ดูชุดทดสอบด้านล่าง)
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ ...stored, isAgency: false }] as any);
    const r = await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", isAgency: false, agencyName: "New Name Co.", phone: "", email: "NEW@Sunrise.example" }] });
    expect(r.status).toBe(200);
    expect(vi.mocked(prisma.user.update).mock.calls[0][0].data).toMatchObject({ agencyName: "New Name Co.", phone: null, email: "new@sunrise.example" });
  });
  it("ผิดรูปแบบ → 400 ทั้งคำขอ ไม่เขียนอะไรลงฐานข้อมูล", async () => {
    const r = await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", email: "bad" }] });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/sunrise/);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
  });
  it("บันทึกกิจกรรมไม่เก็บเบอร์/อีเมล มีแต่ว่าใครถูกแก้", async () => {
    caller.isAdmin = true; // Admin ข้ามการตรวจธงเทียบค่าเดิม จึงอ่านรายชื่อ 2 ครั้ง: ก่อนบันทึก (before) และหลังบันทึก
    vi.mocked(prisma.user.findMany).mockReset()
      .mockResolvedValueOnce([stored] as any)
      .mockResolvedValue([{ ...stored, phone: "089-999-9999" }] as any);
    await call("PUT", "/api/users", { users: [{ id: "sunrise", name: "Sunrise", isAgency: true, phone: "089-999-9999" }] });
    await new Promise((r) => setTimeout(r, 30));
    const audit = vi.mocked(prisma.auditLog.create).mock.calls.map((c) => JSON.stringify(c[0]));
    expect(audit.some((s) => s.includes("contactChanged") && s.includes("sunrise"))).toBe(true);
    expect(audit.some((s) => s.includes("089-999-9999") || s.includes("ops@sunrise.example"))).toBe(false);
  });
});
