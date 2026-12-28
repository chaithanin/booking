import { describe, expect, it } from "vitest";
import {
  AGENCY_ACTIVITY_TYPES,
  buildAgencyEvent,
  discountRequestedEventId,
  downloadFormat,
  loginEventId,
  pricelistEventId,
  quotationDownloadedEventId,
  quotationIssuedEventId,
  quotationNoCandidates,
  standardPrice,
  type AgencyLoginEvent,
  type DiscountRequestedEvent,
  type QuotationIssuedEvent,
} from "./agencyActivity";
import { WEBHOOK_SOURCE } from "./webhooks";

const actor = { uid: "agency_a", name: "Agency A", agencyCode: "AG-0123" };
const at = new Date("2026-12-19T03:00:00.000Z");

describe("agency activity events (BK-08)", () => {
  it("uses stable, idempotent ids", () => {
    expect(loginEventId("agency_a", 1797000000000)).toBe("login:agency_a:1797000000000");
    expect(pricelistEventId("agency_a", 1797000000000)).toBe("pl:agency_a:1797000000000");
    expect(quotationIssuedEventId("No. LV0019122612")).toBe("quo:No. LV0019122612");
    expect(quotationDownloadedEventId("No. LV0019122612", 1797000000000)).toBe("quodl:No. LV0019122612:1797000000000");
    expect(discountRequestedEventId("QT-20261219-0001")).toBe("qreq:QT-20261219-0001");
  });

  it("wraps fields in the same envelope as booking.status_changed", () => {
    const e = buildAgencyEvent<AgencyLoginEvent>("agency.login", loginEventId(actor.uid, at.getTime()), actor, {}, at);
    expect(e).toEqual({
      id: "login:agency_a:1797649200000",
      type: "agency.login",
      version: 1,
      source: WEBHOOK_SOURCE,
      occurredAt: "2026-12-19T03:00:00.000Z",
      agency: "AG-0123",
      byUser: { id: "agency_a", name: "Agency A", isAgency: true },
    });
  });

  it("falls back to the account name when the agency code is not linked", () => {
    const e = buildAgencyEvent<AgencyLoginEvent>("agency.login", "x", { ...actor, agencyCode: "  " }, {}, at);
    expect(e.agency).toBe("Agency A");
  });

  it("quotation and discount events carry only the customer name (no phone/email)", () => {
    const q = buildAgencyEvent<QuotationIssuedEvent>("agency.quotation_issued", quotationIssuedEventId("No. LV1"), actor, {
      quotationNo: "No. LV1", project: "Project LOVEIT", room: "A1203", quota: "FQ", price: 3500000, discount: 0, customerName: "John Smith", discountRequestId: null,
    }, at);
    expect(q).toMatchObject({ type: "agency.quotation_issued", quotationNo: "No. LV1", price: 3500000, discount: 0, customerName: "John Smith" });
    const r = buildAgencyEvent<DiscountRequestedEvent>("agency.discount_requested", discountRequestedEventId("QT-1"), actor, {
      requestId: "QT-1", quotationNo: "No. LV1", project: "Project LOVEIT", room: "A1203", quota: "FQ", price: 3500000, requestedDiscount: 30000, customerName: "John Smith",
    }, at);
    for (const e of [q, r]) {
      const json = JSON.stringify(e).toLowerCase();
      expect(json).not.toContain("phone");
      expect(json).not.toContain("email");
      expect(json).not.toContain("mobile");
    }
  });

  it("lists exactly the documented event types", () => {
    expect([...AGENCY_ACTIVITY_TYPES].sort()).toEqual([
      "agency.discount_requested",
      "agency.login",
      "agency.pricelist_downloaded",
      "agency.quotation_downloaded",
      "agency.quotation_issued",
      "agency.sales_support_requested",
    ]);
  });

  it("normalises the download format", () => {
    expect(downloadFormat("print")).toBe("print");
    expect(downloadFormat("pdf")).toBe("pdf");
    expect(downloadFormat("anything")).toBe("pdf");
  });

  it("prices a quotation by its quota label (standard price, before discount)", () => {
    const room = { quota: "", price: 3000000, priceTC: 3100000, priceFQ: 3500000, priceTQ: 3300000 };
    expect(standardPrice(room, "Foreigner")).toBe(3500000);
    expect(standardPrice(room, "Thai")).toBe(3300000);
    expect(standardPrice(room, "Thai Company")).toBe(3100000);
    expect(standardPrice(null, "Thai")).toBe(0);
  });

  it("matches quotation numbers with or without the 'No. ' prefix", () => {
    expect(quotationNoCandidates("No. LV1")).toEqual(["No. LV1", "LV1"]);
    expect(quotationNoCandidates("LV1")).toEqual(["LV1", "No. LV1"]);
    expect(quotationNoCandidates("  ")).toEqual([]);
  });
});
