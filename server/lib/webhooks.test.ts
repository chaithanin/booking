import { afterEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import type { Room as DbRoom } from "@prisma/client";
import { backoffMinutes, buildBookingEvent, maskUrl, priceForQuota, signPayload, webhooksEnabled } from "./webhooks";

const room = (over: Partial<DbRoom> = {}): DbRoom => ({
  id: "r1", project: "MARINA GOLDEN BAY VICTORIA", building: "", floor: "9", room: "927", status: "Booked", size: "35", sizeValue: 35, view: "",
  price: 3200000, priceTC: 3200000, priceFQ: 3500000, priceTQ: 3300000, type: "1Bed", lastUpdate: new Date("2026-09-10T03:00:00Z"), note: "",
  customer: "สมชาย ใจดี", mobile: "0812345678", sale: "Anna", agency: "AG-001", quota: "FQ", payment: "CASH", bookingId: "BK-1", bookingTime: null,
  lockedBy: null, lockExpires: null, sortOrder: 0, version: 1, updatedBy: "anna",
  ...over,
} as DbRoom);

describe("webhooks", () => {
  afterEach(() => { delete process.env.AGENCY_CARE_WEBHOOK_URL; delete process.env.AGENCY_CARE_WEBHOOK_SECRET; });

  it("is disabled until both URL and secret are set", () => {
    expect(webhooksEnabled()).toBe(false);
    process.env.AGENCY_CARE_WEBHOOK_URL = "https://agency.example.com/api/integrations/booking/events";
    expect(webhooksEnabled()).toBe(false);
    process.env.AGENCY_CARE_WEBHOOK_SECRET = "s3cret";
    expect(webhooksEnabled()).toBe(true);
  });

  it("picks the price that matches the quota", () => {
    expect(priceForQuota(room({ quota: "FQ" }))).toBe(3500000);
    expect(priceForQuota(room({ quota: "TQ" }))).toBe(3300000);
    expect(priceForQuota(room({ quota: "TC" }))).toBe(3200000);
    expect(priceForQuota(room({ quota: "", priceTC: 0, price: 1000 }))).toBe(1000);
  });

  it("builds an event without customer personal data", () => {
    const e = buildBookingEvent({ room: room(), fromStatus: "Available", toStatus: "Booked", reason: "booking", byUser: { uid: "anna", name: "Anna", isAgency: false } });
    expect(e.type).toBe("booking.status_changed");
    expect(e.project).toBe("MARINA GOLDEN BAY VICTORIA");
    expect(e.room).toEqual({ code: "927", building: "", floor: "9", type: "1Bed", size: "35", sizeValue: 35 });
    expect(e.agency).toBe("AG-001");
    expect(e.price).toBe(3500000);
    expect(e.byUser).toEqual({ id: "anna", name: "Anna", isAgency: false });
    const json = JSON.stringify(e);
    expect(json).not.toContain("สมชาย");
    expect(json).not.toContain("0812345678");
    expect(e.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("signs the timestamp and body with HMAC-SHA256 (same scheme the receiver verifies)", () => {
    const body = '{"id":"x"}';
    const sig = signPayload("s3cret", "1700000000", body);
    const expected = `v1=${createHmac("sha256", "s3cret").update("1700000000." + body).digest("hex")}`;
    expect(sig).toBe(expected);
    expect(signPayload("other", "1700000000", body)).not.toBe(expected);
  });

  it("backs off 1, 5, 15, 60, 360 minutes and then stays at 360", () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(backoffMinutes)).toEqual([1, 5, 15, 60, 360, 360, 360]);
  });

  it("masks query strings and credentials in the displayed URL", () => {
    expect(maskUrl("https://user:pw@agency.example.com/api/integrations/booking/events?token=1")).toBe("https://agency.example.com/api/integrations/booking/events");
    expect(maskUrl("")).toBe("");
  });
});
