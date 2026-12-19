import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHmac } from "node:crypto";

/**
 * ทดสอบ endpoint ผลอนุมัติจาก Agency Care ผ่าน HTTP จริง (express + raw body) โดยใช้ฐานข้อมูลจำลองในหน่วยความจำ
 * ครอบคลุม: 503 ไม่ตั้ง secret · 401 ลายเซ็น/เวลา · 400 body · 404 · 409 · idempotency ด้วย id
 */

type Row = { id: string; status: string; data: Record<string, unknown>; updatedAt: Date };
const store = new Map<string, Row>();

vi.mock("../db", () => ({
  prisma: {
    quotationRequest: {
      findUnique: async ({ where }: { where: { id: string } }) => store.get(where.id) ?? null,
      findFirst: async ({ where }: { where: { data: { path: string[]; equals: unknown } } }) =>
        [...store.values()].find((r) => r.data[where.data.path[0]] === where.data.equals) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; status?: string; updatedAt?: Date }; data: { status: string; data: Record<string, unknown> } }) => {
        const r = store.get(where.id);
        if (!r || (where.status && r.status !== where.status) || (where.updatedAt && r.updatedAt.getTime() !== where.updatedAt.getTime())) return { count: 0 };
        store.set(r.id, { ...r, status: data.status, data: data.data, updatedAt: new Date(r.updatedAt.getTime() + 1) });
        return { count: 1 };
      },
    },
  },
}));

const { AGENCY_CARE_DECISIONS_PATH, discountDecisionsRouter } = await import("./discountDecisions");

const SECRET = "test-shared-secret";
let server: Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use((req, res, next) => (req.path === AGENCY_CARE_DECISIONS_PATH ? express.raw({ type: () => true })(req, res, next) : next()));
  app.use(discountDecisionsRouter);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

beforeEach(() => {
  process.env.AGENCY_CARE_WEBHOOK_SECRET = SECRET;
  store.clear();
  store.set("QT-1", {
    id: "QT-1",
    status: "pending",
    updatedAt: new Date("2026-12-19T00:00:00Z"),
    data: { id: "QT-1", requestedDiscount: 30000, customerName: "John Smith", customerPhone: "0812345678", auditLog: [] },
  });
});
afterEach(() => { delete process.env.AGENCY_CARE_WEBHOOK_SECRET; });

const decision = (over: Record<string, unknown> = {}) => ({
  id: "dec-1", requestId: "QT-1", decision: "adjusted", approvedDiscount: 20000, reason: "ตามนโยบาย",
  decidedBy: { id: "ac-7", name: "Approver" }, decidedAt: "2026-12-19T03:00:00Z", ...over,
});

async function send(body: unknown, opts: { secret?: string; ts?: number; eventId?: string; raw?: string } = {}) {
  const raw = opts.raw ?? JSON.stringify(body);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const sig = `v1=${createHmac("sha256", opts.secret ?? SECRET).update(`${ts}.${raw}`).digest("hex")}`;
  const res = await fetch(`${base}${AGENCY_CARE_DECISIONS_PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-AgencyCare-Event-Id": opts.eventId ?? String((body as { id?: string })?.id ?? ""),
      "X-AgencyCare-Timestamp": ts,
      "X-AgencyCare-Signature": sig,
    },
    body: raw,
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> };
}

describe("POST /api/integrations/agency-care/discount-decisions", () => {
  it("returns 503 when the shared secret is not configured", async () => {
    delete process.env.AGENCY_CARE_WEBHOOK_SECRET;
    expect((await send(decision())).status).toBe(503);
  });

  it("rejects a bad signature or a stale timestamp with 401 and changes nothing", async () => {
    expect((await send(decision(), { secret: "wrong" })).status).toBe(401);
    expect((await send(decision(), { ts: Math.floor(Date.now() / 1000) - 600 })).status).toBe(401);
    expect(store.get("QT-1")!.status).toBe("pending");
  });

  it("requires the event-id header to match body.id", async () => {
    expect((await send(decision(), { eventId: "other" })).status).toBe(400);
  });

  it("applies an adjusted decision, records it, and returns only the outcome (no customer data)", async () => {
    const r = await send(decision());
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, duplicate: false, requestId: "QT-1", status: "adjusted", approvedDiscount: 20000 });
    const row = store.get("QT-1")!;
    expect(row.status).toBe("adjusted");
    expect(row.data).toMatchObject({ approvedDiscount: 20000, decisionEventId: "dec-1", decisionSource: "agency-care", decisionReason: "ตามนโยบาย", decidedBy: { id: "ac-7", name: "Approver" } });
    expect((row.data.auditLog as unknown[]).length).toBe(1);
  });

  it("is idempotent by id: replaying the same event returns 200 without writing again", async () => {
    await send(decision());
    const before = store.get("QT-1")!;
    const r = await send(decision());
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, duplicate: true, status: "adjusted", approvedDiscount: 20000 });
    expect(store.get("QT-1")).toBe(before);
  });

  it("returns 409 for a different decision on a request that is no longer pending", async () => {
    await send(decision());
    const r = await send(decision({ id: "dec-2", decision: "rejected" }));
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("REQUEST_NOT_PENDING");
    expect(store.get("QT-1")!.status).toBe("adjusted");
  });

  it("returns 409 when an event id is reused for another request", async () => {
    store.set("QT-2", { ...store.get("QT-1")!, id: "QT-2", data: { id: "QT-2", requestedDiscount: 10000 } });
    await send(decision());
    const r = await send(decision({ requestId: "QT-2" }));
    expect(r.status).toBe(409);
    expect(store.get("QT-2")!.status).toBe("pending");
  });

  it("returns 404 for an unknown requestId", async () => {
    expect((await send(decision({ requestId: "QT-404" }))).status).toBe(404);
  });

  it("validates the decision rules (approved must equal the request, adjusted needs a figure)", async () => {
    expect((await send(decision({ decision: "approved", approvedDiscount: 10000 }))).status).toBe(400);
    expect((await send(decision({ approvedDiscount: undefined }))).status).toBe(400);
    expect((await send(decision({ decision: "maybe" }))).status).toBe(400);
    expect((await send(null, { raw: "not json", eventId: "x" })).status).toBe(400);
    const ok = await send(decision({ decision: "approved", approvedDiscount: undefined }));
    expect(ok.json).toMatchObject({ status: "approved", approvedDiscount: 30000 });
  });

  it("stores a rejection reason where the old approval screen reads it", async () => {
    await send(decision({ decision: "rejected", approvedDiscount: undefined, reason: "เกินวงเงิน" }));
    expect(store.get("QT-1")!.data).toMatchObject({ rejectReason: "เกินวงเงิน", approvedDiscount: null });
  });
});
