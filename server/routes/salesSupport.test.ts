import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const prisma: any = {
    user: { findUnique: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    room: { findFirst: vi.fn() },
    webhookDelivery: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  return { prisma };
});
vi.mock("../lib/webhooks", async (orig) => ({ ...(await orig<typeof import("../lib/webhooks")>()), scheduleDelivery: vi.fn() }));

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { signToken } from "../auth";
import { salesSupportRouter } from "./salesSupport";

let server: Server;
let base = "";
let uid = "agency1";
const token = () => signToken({ uid, name: uid, isAdmin: false, isAgency: true });
const post = (body: unknown) => fetch(`${base}/api/sales-support-requests`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: JSON.stringify(body) });

const users: Record<string, any> = {
  agency1: { id: "agency1", name: "Sunrise", isAgency: true, isAdmin: false, agencyCode: "AG-7" },
  agency2: { id: "agency2", name: "Other Agency", isAgency: true, isAdmin: false, agencyCode: "AG-8" },
  staff: { id: "staff", name: "Staff", isAgency: false, isAdmin: false, agencyCode: null },
  boss: { id: "boss", name: "Boss", isAgency: true, isAdmin: true, agencyCode: "AG-9" },
};
const room = { project: "Project LOVEIT", building: "A", floor: "2", room: "A203", status: "Available", quota: "", price: 5_860_494, priceTC: 5_860_494, priceTQ: 5_950_494, priceFQ: 6_060_494 };
let n = 0;
/** Each test sends a unit nobody has sent yet: the 5-minute guard is kept per agency and unit across the whole run. */
const fresh = () => `T${++n}`;
const body = { project: "Project LOVEIT", room: "A203", topic: "discount", requestedDiscount: 100000, customerName: "Mr. Lee", message: "Customer pays in full", quota: "FQ" };

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(salesSupportRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  process.env.AGENCY_CARE_WEBHOOK_URL = "https://agency-care.example/api/integrations/booking/events";
  process.env.AGENCY_CARE_WEBHOOK_SECRET = "test-secret";
  uid = "agency1";
  vi.mocked(prisma.user.findUnique).mockReset().mockImplementation((async (a: any) => users[a.where.id] ?? null) as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockResolvedValue({ functions: {} } as any);
  vi.mocked(prisma.room.findFirst).mockReset().mockImplementation((async (a: any) => ({ ...room, room: a.where.room })) as any);
  vi.mocked(prisma.webhookDelivery.create).mockReset().mockResolvedValue({} as any);
});
afterEach(() => { delete process.env.AGENCY_CARE_WEBHOOK_URL; delete process.env.AGENCY_CARE_WEBHOOK_SECRET; });

describe("POST /api/sales-support-requests", () => {
  it("queues one agency.sales_support_requested event with the price read from the database", async () => {
    const unit = fresh();
    const r = await post({ ...body, room: unit });
    expect(r.status).toBe(201);
    const { requestId } = await r.json();
    expect(prisma.webhookDelivery.create).toHaveBeenCalledTimes(1);
    const data = vi.mocked(prisma.webhookDelivery.create).mock.calls[0][0].data as any;
    expect(data.eventType).toBe("agency.sales_support_requested");
    expect(data.eventId).toBe(`ssr:${requestId}`);
    expect(data.payload).toMatchObject({
      type: "agency.sales_support_requested", requestId, agency: "AG-7", topic: "discount",
      project: "Project LOVEIT", building: "A", floor: "2", room: unit, quota: "FQ", price: 6_060_494,
      requestedDiscount: 100000, customerName: "Mr. Lee", message: "Customer pays in full", byUser: { id: "agency1", isAgency: true },
    });
  });

  it("does not send phone or email, and ignores any price the browser claims", async () => {
    await post({ ...body, room: fresh(), price: 1, mobile: "+66-81-555-0199", email: "a@b.c" });
    const json = JSON.stringify(vi.mocked(prisma.webhookDelivery.create).mock.calls[0][0].data.payload);
    // ใช้เบอร์ที่ UUID สุ่มใน payload ไม่มีทางมีได้ (เดิมใช้ "081" ซึ่งบังเอิญตรงกับ hex ของ UUID ทำให้เทสต์ล้มเป็นบางครั้ง)
    expect(json).not.toContain("555-0199");
    expect(json).not.toContain("a@b.c");
    expect(JSON.parse(json).price).toBe(6_060_494);
  });

  it("is for agency accounts only", async () => {
    uid = "staff";
    expect((await post(body)).status).toBe(403);
    uid = "boss";
    expect((await post(body)).status).toBe(403);
    expect(prisma.webhookDelivery.create).not.toHaveBeenCalled();
  });

  it("rejects a bad form, an unknown unit and a unit that is no longer Available", async () => {
    expect((await post({ ...body, topic: "nope" })).status).toBe(400);
    vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(null as any);
    expect((await post(body)).status).toBe(404);
    vi.mocked(prisma.room.findFirst).mockResolvedValueOnce({ ...room, status: "Booked" } as any);
    const r = await post(body);
    expect(r.status).toBe(409);
    expect((await r.json()).code).toBe("UNIT_UNAVAILABLE");
    expect(prisma.webhookDelivery.create).not.toHaveBeenCalled();
  });

  it("tells the agency when Agency Care is not connected, instead of pretending it was sent", async () => {
    delete process.env.AGENCY_CARE_WEBHOOK_URL;
    const r = await post({ ...body, room: fresh() });
    expect(r.status).toBe(503);
    expect(prisma.webhookDelivery.create).not.toHaveBeenCalled();
  });

  it("tells the agency when the queue write fails", async () => {
    vi.mocked(prisma.webhookDelivery.create).mockRejectedValueOnce(new Error("db down"));
    const r = await post({ ...body, room: fresh() });
    expect(r.status).toBe(500);
    expect((await r.json()).error).toMatch(/try again/i);
  });

  it("the same agency cannot re-send the same unit within 5 minutes, but another agency or unit can", async () => {
    const a = fresh(), b = fresh();
    uid = "agency2";
    expect((await post({ ...body, room: a })).status).toBe(201);
    expect((await post({ ...body, room: a })).status).toBe(429);
    expect((await post({ ...body, room: b })).status).toBe(201);
    uid = "agency1";
    expect((await post({ ...body, room: a })).status).toBe(201);
  });
});
