import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  applyDecision,
  checkApprovedDiscountUse,
  classifyDecision,
  isRequestOwner,
  markRequestUsed,
  parseDecisionBody,
  resolveApprovedDiscount,
  sanitizeNewRequest,
  verifyAgencyCareSignature,
  type RequestRow,
} from "./discountRequests";

const agency = { uid: "agency_a", name: "Agency A" };

const request = (status: string, over: Record<string, unknown> = {}): RequestRow => ({
  id: "QT-20261219-0001",
  status,
  data: {
    id: "QT-20261219-0001",
    project: "Project LOVEIT",
    room: "A1203",
    quota: "Foreigner",
    customerName: "John Smith",
    requestedDiscount: 30000,
    createdBy: "Agency A",
    createdById: "agency_a",
    ...over,
  },
});

const issue = (row: RequestRow | null, over: Partial<Parameters<typeof checkApprovedDiscountUse>[0]> = {}) =>
  checkApprovedDiscountUse({
    request: row,
    user: agency,
    discount: 30000,
    project: "Project LOVEIT",
    unit: "A1203",
    quota: "Foreigner",
    customerName: "john  smith",
    ...over,
  });

describe("checkApprovedDiscountUse (BK-07)", () => {
  it("allows the owner to issue with exactly the approved discount", () => {
    expect(issue(request("approved"))).toBeNull();
    expect(issue(request("adjusted", { approvedDiscount: 20000 }), { discount: 20000 })).toBeNull();
  });

  it("rejects unknown requests and requests of other users the same way (no existence leak)", () => {
    expect(issue(null)?.code).toBe("DISCOUNT_REQUEST_NOT_FOUND");
    expect(issue(request("approved"), { user: { uid: "agency_b", name: "Agency B" } })?.code).toBe("DISCOUNT_REQUEST_NOT_FOUND");
  });

  it("rejects pending/rejected requests", () => {
    expect(issue(request("pending"))?.code).toBe("DISCOUNT_NOT_APPROVED");
    expect(issue(request("rejected"))?.code).toBe("DISCOUNT_NOT_APPROVED");
  });

  it("rejects a discount different from the approved one (higher or lower)", () => {
    expect(issue(request("approved"), { discount: 50000 })?.code).toBe("DISCOUNT_MISMATCH");
    expect(issue(request("adjusted", { approvedDiscount: 20000 }), { discount: 30000 })?.code).toBe("DISCOUNT_MISMATCH");
  });

  it("rejects a request that already issued a quotation", () => {
    expect(issue(request("approved", { usedQuotationNo: "No. LV001" }))?.code).toBe("DISCOUNT_REQUEST_ALREADY_USED");
  });

  it("rejects using the approval on another unit, project, quota or customer", () => {
    expect(issue(request("approved"), { unit: "A1204" })?.code).toBe("DISCOUNT_REQUEST_MISMATCH");
    expect(issue(request("approved"), { project: "Project LUMINA" })?.code).toBe("DISCOUNT_REQUEST_MISMATCH");
    expect(issue(request("approved"), { quota: "Thai" })?.code).toBe("DISCOUNT_REQUEST_MISMATCH");
    expect(issue(request("approved"), { customerName: "Someone Else" })?.code).toBe("DISCOUNT_REQUEST_MISMATCH");
  });

  it("legacy requests without createdById fall back to the creator name", () => {
    const legacy = request("approved", { createdById: undefined });
    expect(isRequestOwner(legacy, agency)).toBe(true);
    expect(isRequestOwner(legacy, { uid: "x", name: "Other" })).toBe(false);
  });

  it("marks the request used and appends an audit entry", () => {
    const d = markRequestUsed(request("approved"), "No. LV001", agency, new Date("2026-12-19T00:00:00Z"));
    expect(d.usedQuotationNo).toBe("No. LV001");
    expect(d.usedAt).toBe("2026-12-19T00:00:00.000Z");
    expect((d.auditLog as unknown[]).at(-1)).toMatchObject({ status: "issued", quotationNo: "No. LV001", userId: "agency_a" });
  });
});

describe("sanitizeNewRequest (BK-06)", () => {
  it("drops server-owned fields so an agency cannot forge an approval", () => {
    const clean = sanitizeNewRequest({ project: "P", requestedDiscount: 5000, status: "approved", approvedDiscount: 100000, usedQuotationNo: "x", decisionEventId: "e", auditLog: [] });
    expect(clean).toEqual({ project: "P", requestedDiscount: 5000 });
  });
});

describe("resolveApprovedDiscount", () => {
  const current = { requestedDiscount: 30000 };
  it("approved = requested amount; a different figure must use adjusted", () => {
    expect(resolveApprovedDiscount("approved", current, undefined)).toEqual({ ok: true, value: 30000 });
    expect(resolveApprovedDiscount("approved", current, 30000)).toEqual({ ok: true, value: 30000 });
    expect(resolveApprovedDiscount("approved", current, 20000).ok).toBe(false);
  });
  it("adjusted requires an integer 1..MAX_DISCOUNT", () => {
    expect(resolveApprovedDiscount("adjusted", current, 20000)).toEqual({ ok: true, value: 20000 });
    expect(resolveApprovedDiscount("adjusted", current, undefined).ok).toBe(false);
    expect(resolveApprovedDiscount("adjusted", current, 0).ok).toBe(false);
    expect(resolveApprovedDiscount("adjusted", current, 100001).ok).toBe(false);
    expect(resolveApprovedDiscount("adjusted", current, 1500.5).ok).toBe(false);
  });
  it("rejected/pending clear the approved figure", () => {
    expect(resolveApprovedDiscount("rejected", current, 20000)).toEqual({ ok: true, value: null });
    expect(resolveApprovedDiscount("pending", current, undefined)).toEqual({ ok: true, value: null });
  });
});

describe("applyDecision", () => {
  const at = new Date("2026-12-19T03:00:00Z");
  it("records who/when/why and keeps rejectReason for the old screen", () => {
    const d = applyDecision({ requestedDiscount: 30000, auditLog: [{ status: "submitted" }] }, {
      status: "rejected", approvedDiscount: null, reason: "เกินวงเงิน", by: { id: "u1", name: "Approver" }, at, source: "agency-care", eventId: "dec-1",
    });
    expect(d).toMatchObject({ status: "rejected", approvedDiscount: null, decisionReason: "เกินวงเงิน", rejectReason: "เกินวงเงิน", decisionEventId: "dec-1", decisionSource: "agency-care" });
    expect(d.decidedBy).toEqual({ id: "u1", name: "Approver" });
    expect((d.auditLog as unknown[]).length).toBe(2);
  });
  it("adjusted stores the approved figure", () => {
    const d = applyDecision({ requestedDiscount: 30000 }, { status: "adjusted", approvedDiscount: 20000, by: { id: "u1", name: "A" }, at, source: "booking" });
    expect(d.approvedDiscount).toBe(20000);
    expect(d.decisionEventId).toBeUndefined();
  });
});

describe("classifyDecision (idempotency)", () => {
  it("same event id = duplicate even after the status changed", () => {
    expect(classifyDecision(request("approved", { decisionEventId: "dec-1" }), "dec-1")).toBe("duplicate");
  });
  it("a new event on a decided request = conflict", () => {
    expect(classifyDecision(request("approved", { decisionEventId: "dec-1" }), "dec-2")).toBe("conflict");
    expect(classifyDecision(request("rejected"), "dec-2")).toBe("conflict");
  });
  it("pending = apply", () => {
    expect(classifyDecision(request("pending"), "dec-1")).toBe("apply");
  });
});

describe("parseDecisionBody", () => {
  const valid = { id: "dec-1", requestId: "QT-1", decision: "adjusted", approvedDiscount: 20000, reason: "  ok  ", decidedBy: { id: "u1", name: "Approver" }, decidedAt: "2026-12-19T03:00:00Z" };
  it("accepts the documented shape", () => {
    const r = parseDecisionBody(valid);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({ ...valid, reason: "ok", decidedAt: "2026-12-19T03:00:00.000Z" });
  });
  it("rejects missing/invalid fields", () => {
    expect(parseDecisionBody(null).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, id: "" }).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, requestId: undefined }).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, decision: "maybe" }).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, approvedDiscount: "20000" }).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, decidedBy: { id: "u1" } }).ok).toBe(false);
    expect(parseDecisionBody({ ...valid, decidedAt: "yesterday" }).ok).toBe(false);
  });
});

describe("verifyAgencyCareSignature", () => {
  const secret = "s3cret-shared";
  const body = JSON.stringify({ id: "dec-1", requestId: "QT-1", decision: "approved" });
  const now = 1_797_000_000_000;
  const ts = String(Math.floor(now / 1000));
  const sign = (t: string, b: string, s = secret) => `v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;

  it("accepts a valid signature (same scheme as outbound webhooks)", () => {
    expect(verifyAgencyCareSignature({ secret, timestamp: ts, signature: sign(ts, body), rawBody: body, nowMs: now })).toEqual({ ok: true });
  });
  it("rejects a tampered body, wrong secret or missing prefix", () => {
    expect(verifyAgencyCareSignature({ secret, timestamp: ts, signature: sign(ts, body), rawBody: body.replace("approved", "adjusted"), nowMs: now }).ok).toBe(false);
    expect(verifyAgencyCareSignature({ secret, timestamp: ts, signature: sign(ts, body, "other"), rawBody: body, nowMs: now }).ok).toBe(false);
    expect(verifyAgencyCareSignature({ secret, timestamp: ts, signature: sign(ts, body).slice(3), rawBody: body, nowMs: now }).ok).toBe(false);
  });
  it("rejects timestamps outside ±5 minutes and missing headers", () => {
    const old = String(Number(ts) - 301);
    const future = String(Number(ts) + 301);
    expect(verifyAgencyCareSignature({ secret, timestamp: old, signature: sign(old, body), rawBody: body, nowMs: now }).ok).toBe(false);
    expect(verifyAgencyCareSignature({ secret, timestamp: future, signature: sign(future, body), rawBody: body, nowMs: now }).ok).toBe(false);
    const edge = String(Number(ts) - 300);
    expect(verifyAgencyCareSignature({ secret, timestamp: edge, signature: sign(edge, body), rawBody: body, nowMs: now }).ok).toBe(true);
    expect(verifyAgencyCareSignature({ secret, timestamp: undefined, signature: sign(ts, body), rawBody: body, nowMs: now }).ok).toBe(false);
    expect(verifyAgencyCareSignature({ secret, timestamp: "abc", signature: sign("abc", body), rawBody: body, nowMs: now }).ok).toBe(false);
  });
});
