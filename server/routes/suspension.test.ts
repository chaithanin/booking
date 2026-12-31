import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * ระงับ / เปิดบัญชีเอเจนซี่คืน (C-01..C-07) ผ่าน HTTP จริง โดยใช้ฐานข้อมูลจำลองในหน่วยความจำ
 * ครอบคลุม: ด่าน token ของบัญชีที่ถูกระงับ · ล็อกอิน · สิทธิ์ Admin · ระงับตัวเอง/บัญชีที่ไม่ใช่เอเจนซี่ · 409 · audit + event
 */

type U = {
  id: string; name: string; passwordHash: string; isAdmin: boolean; isAgency: boolean; agencyCode: string | null;
  suspendedAt: Date | null; suspendedBy: string | null; suspendReason: string | null; createdAt: Date; updatedAt: Date;
};
const users = new Map<string, U>();
const audits: { action: string; targetId?: string; outcome?: string }[] = [];
const events: { type: string; byUser: { id: string }; by?: { id: string }; reason?: string | null }[] = [];

const matches = (u: U, where: Record<string, unknown>) =>
  Object.entries(where).every(([k, v]) => {
    const cur = (u as unknown as Record<string, unknown>)[k];
    if (v && typeof v === "object" && "not" in (v as object)) return cur !== (v as { not: unknown }).not;
    return cur === v;
  });

vi.mock("../db", () => ({
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      findFirst: async () => null,
      findMany: async () => [...users.values()],
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<U> }) => {
        const u = users.get(where.id as string);
        if (!u || !matches(u, where)) return { count: 0 };
        users.set(u.id, { ...u, ...data, updatedAt: new Date() });
        return { count: 1 };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<U> }) => {
        const u = users.get(where.id)!;
        users.set(u.id, { ...u, ...data });
        return users.get(u.id);
      },
    },
    userPermission: { findUnique: async () => null },
  },
}));
vi.mock("../lib/auditLog", () => ({
  recordAudit: async (a: { action: string; targetId?: string; outcome?: string }) => { audits.push(a); return true; },
  actorOf: (u: unknown) => u,
}));
vi.mock("../lib/agencyActivity", async (orig) => {
  const real = await orig<typeof import("../lib/agencyActivity")>();
  return { ...real, recordAgencyActivity: async (e: (typeof events)[number]) => { events.push(e); } };
});

const { hashPassword, signToken } = await import("../auth");
const { blockSuspendedAccounts, forgetSuspension, normalizeSuspendReason, suspensionTargetError, SUSPENDED_CODE } = await import("../lib/suspension");
const { usersRouter } = await import("./users");
const { authRouter } = await import("./auth");

let server: Server;
let base = "";
const token = (id: string) => {
  const u = users.get(id)!;
  return signToken({ uid: u.id, name: u.name, isAdmin: u.isAdmin, isAgency: u.isAgency });
};
const call = (path: string, opts: { method?: string; as?: string; body?: unknown } = {}) =>
  fetch(base + path, {
    method: opts.method ?? "GET",
    headers: { "Content-Type": "application/json", ...(opts.as ? { Authorization: `Bearer ${token(opts.as)}` } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
const add = (id: string, over: Partial<U> = {}) => {
  users.set(id, {
    id, name: id.toUpperCase(), passwordHash: hashPassword("password123"), isAdmin: false, isAgency: false, agencyCode: null,
    suspendedAt: null, suspendedBy: null, suspendReason: null, createdAt: new Date(), updatedAt: new Date(), ...over,
  });
  forgetSuspension(id);
};

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(blockSuspendedAccounts);
  app.use(authRouter);
  app.use(usersRouter);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  users.clear();
  audits.length = 0;
  events.length = 0;
  add("boss", { isAdmin: true });
  add("helper"); // ผู้ใช้ทั่วไป
  add("agent", { isAgency: true, agencyCode: "AG-7" });
  add("sale");
});

describe("suspension rules", () => {
  it("reason is required, trimmed and bounded", () => {
    expect(normalizeSuspendReason("  late payments  ")).toEqual({ ok: true, value: "late payments" });
    expect(normalizeSuspendReason("")).toMatchObject({ ok: false });
    expect(normalizeSuspendReason(undefined)).toMatchObject({ ok: false });
    expect(normalizeSuspendReason("x".repeat(501))).toMatchObject({ ok: false });
    expect(normalizeSuspendReason("line one\nline two")).toMatchObject({ ok: true });
    expect(normalizeSuspendReason("bad\u0007")).toMatchObject({ ok: false });
  });

  it("only agency accounts, never yourself", () => {
    const agency = { id: "a", isAdmin: false, isAgency: true, suspendedAt: null };
    expect(suspensionTargetError(null, "boss", "suspend")).toMatchObject({ status: 404 });
    expect(suspensionTargetError({ ...agency, id: "boss" }, "boss", "suspend")).toMatchObject({ status: 400 });
    expect(suspensionTargetError({ ...agency, isAgency: false }, "boss", "suspend")).toMatchObject({ status: 400 });
    expect(suspensionTargetError({ ...agency, isAdmin: true }, "boss", "suspend")).toMatchObject({ status: 400 });
    expect(suspensionTargetError(agency, "boss", "suspend")).toBeNull();
    expect(suspensionTargetError(agency, "boss", "reactivate")).toMatchObject({ status: 409 });
    expect(suspensionTargetError({ ...agency, suspendedAt: new Date() }, "boss", "suspend")).toMatchObject({ status: 409 });
  });
});

describe("POST /api/users/:id/suspend and /reactivate", () => {
  it("an admin suspends an agency account: its open session is cut off at the next request", async () => {
    const before = await call("/api/auth/me", { as: "agent" });
    expect(before.status).toBe(200);

    const r = await call("/api/users/agent/suspend", { method: "POST", as: "boss", body: { reason: "Contract on hold" } });
    expect(r.status).toBe(200);
    expect((await r.json()).data).toMatchObject({ id: "agent", suspendReason: "Contract on hold" });
    expect(users.get("agent")).toMatchObject({ suspendedBy: "boss", suspendReason: "Contract on hold" });

    const after = await call("/api/auth/me", { as: "agent" });
    expect(after.status).toBe(401);
    expect(await after.json()).toMatchObject({ code: SUSPENDED_CODE });

    expect(audits.map((a) => a.action)).toContain("user.suspend");
    expect(events).toEqual([expect.objectContaining({ type: "agency.account_suspended", byUser: expect.objectContaining({ id: "agent" }), by: { id: "boss", name: "BOSS" }, reason: "Contract on hold" })]);
  });

  it("a suspended account cannot log in, but only after the right password", async () => {
    users.set("agent", { ...users.get("agent")!, suspendedAt: new Date() });
    const wrong = await call("/api/auth/login", { method: "POST", body: { username: "agent", password: "nope-nope" } });
    expect(wrong.status).toBe(401);
    const right = await call("/api/auth/login", { method: "POST", body: { username: "agent", password: "password123" } });
    expect(right.status).toBe(403);
    expect(await right.json()).toMatchObject({ code: SUSPENDED_CODE });
    expect(audits.find((a) => a.outcome === "denied")).toMatchObject({ action: "auth.login_failed" });
  });

  it("reactivating lets the account in again and keeps everything else", async () => {
    users.set("agent", { ...users.get("agent")!, suspendedAt: new Date(), suspendedBy: "boss", suspendReason: "x" });
    forgetSuspension("agent");
    const r = await call("/api/users/agent/reactivate", { method: "POST", as: "boss", body: {} });
    expect(r.status).toBe(200);
    expect(users.get("agent")).toMatchObject({ suspendedAt: null, suspendedBy: null, suspendReason: null, agencyCode: "AG-7", isAgency: true });
    const login = await call("/api/auth/login", { method: "POST", body: { username: "agent", password: "password123" } });
    expect(login.status).toBe(200);
    expect((await call("/api/auth/me", { as: "agent" })).status).toBe(200);
    expect(events.map((e) => e.type)).toEqual(["agency.account_reactivated", "agency.login"]);
  });

  it("is admin only", async () => {
    const r = await call("/api/users/agent/suspend", { method: "POST", as: "helper", body: { reason: "x" } });
    expect(r.status).toBe(403);
    expect((await call("/api/users/agent/suspend", { method: "POST", body: { reason: "x" } })).status).toBe(401);
    expect(users.get("agent")!.suspendedAt).toBeNull();
  });

  it("refuses staff accounts, yourself, a missing reason, and suspending twice", async () => {
    expect((await call("/api/users/sale/suspend", { method: "POST", as: "boss", body: { reason: "x" } })).status).toBe(400);
    expect((await call("/api/users/boss/suspend", { method: "POST", as: "boss", body: { reason: "x" } })).status).toBe(400);
    expect((await call("/api/users/agent/suspend", { method: "POST", as: "boss", body: {} })).status).toBe(400);
    expect((await call("/api/users/ghost/suspend", { method: "POST", as: "boss", body: { reason: "x" } })).status).toBe(404);
    expect((await call("/api/users/agent/suspend", { method: "POST", as: "boss", body: { reason: "x" } })).status).toBe(200);
    expect((await call("/api/users/agent/suspend", { method: "POST", as: "boss", body: { reason: "x" } })).status).toBe(409);
    expect((await call("/api/users/sale/reactivate", { method: "POST", as: "boss", body: {} })).status).toBe(400);
  });

  it("other accounts are not affected by the gate", async () => {
    await call("/api/users/agent/suspend", { method: "POST", as: "boss", body: { reason: "x" } });
    expect((await call("/api/auth/me", { as: "sale" })).status).toBe(200);
    expect((await call("/api/auth/me", { as: "boss" })).status).toBe(200);
  });
});
