import { describe, expect, it } from "vitest";
import { agencyDirectIssueError, maskQuotation, requestToClient, toClient, PRIVATE_QUOTATION_FIELDS } from "./quotations";

const row = {
  project: "OLYMPUS", quotationNo: "Q-001", date: "2026-11-10", agency: "ACME",
  customerId: "C-9", contactName: "คุณเอ", email: "a@example.com", quota: "FQ",
  phone: "0812345678", status: "Issued", expireDate: "2026-12-10", salesPerson: "นายบี",
  unit: "APOLLO101", remark: "ด่วน", agencyId: "ag-1", createdBy: "นายบี", createdAt: new Date("2026-11-10T00:00:00Z"),
};

describe("maskQuotation", () => {
  it("ลบเฉพาะข้อมูลลูกค้า (ชื่อ อีเมล เบอร์ รหัส) เหลือข้อมูลอื่นครบ", () => {
    const masked = maskQuotation(toClient(row));
    expect(masked.ContactName).toBe("");
    expect(masked.Email).toBe("");
    expect(masked.Phone).toBe("");
    expect(masked.CustomerID).toBe("");
    // ข้อมูลที่ไม่ใช่ของลูกค้าต้องยังอยู่ — ไม่งั้นหน้าเว็บของผู้ใช้ภายในจะใช้ไม่ได้
    expect(masked.Project).toBe("OLYMPUS");
    expect(masked.QuotationNo).toBe("Q-001");
    expect(masked.Unit).toBe("APOLLO101");
    expect(masked.SalesPerson).toBe("นายบี");
    expect(masked.Status).toBe("Issued");
    expect(masked.Agency).toBe("ACME");
  });

  it("ช่องที่ปิดบังตรงกับรายการ PRIVATE_QUOTATION_FIELDS และไม่หลงเหลือค่าจริง", () => {
    const full = toClient(row);
    const masked = maskQuotation(full);
    for (const f of PRIVATE_QUOTATION_FIELDS) {
      expect(full[f], `ค่าจริงของ ${f} ต้องไม่ว่างก่อนปิดบัง`).not.toBe("");
      expect(masked[f], `${f} ต้องถูกปิดบัง`).toBe("");
    }
  });

  it("ไม่แก้ของเดิม (คืนสำเนาใหม่)", () => {
    const full = toClient(row);
    maskQuotation(full);
    expect(full.ContactName).toBe("คุณเอ");
  });
});

describe("agencyDirectIssueError (BK-05)", () => {
  it("เอเจนซี่ออกใบราคามาตรฐานได้", () => {
    expect(agencyDirectIssueError(true, "Unit: 927, Quota: Thai")).toBeNull();
  });

  it("เอเจนซี่ใส่ส่วนลดเองไม่ได้ ต้องขออนุมัติ", () => {
    const err = agencyDirectIssueError(true, "Unit: 927, Quota: Thai, Discount: 50,000");
    expect(err?.status).toBe(403);
    expect(err?.code).toBe("AGENCY_DISCOUNT_NEEDS_APPROVAL");
  });

  it("ผู้ใช้ภายใน (หรือแอดมินที่เป็นเอเจนซี่ด้วย) ใส่ส่วนลดได้ตามเดิม", () => {
    expect(agencyDirectIssueError(false, "Discount: 50000")).toBeNull();
  });
});

describe("requestToClient (BK-07)", () => {
  const createdAt = new Date("2026-12-19T00:00:00Z");
  it("adds computed requested/approved discount and the linked quotation", () => {
    const r = requestToClient({ id: "QT-1", status: "adjusted", createdAt, data: { requestedDiscount: 30000, approvedDiscount: 20000, usedQuotationNo: "No. LV1" } });
    expect(r).toMatchObject({ id: "QT-1", status: "adjusted", requestedDiscount: 30000, approvedDiscount: 20000, usedQuotationNo: "No. LV1", createdAt: "2026-12-19T00:00:00.000Z" });
  });
  it("the row status wins over a status copied into data", () => {
    const r = requestToClient({ id: "QT-1", status: "pending", createdAt, data: { status: "approved", requestedDiscount: 30000 } });
    expect(r.status).toBe("pending");
    expect(r.approvedDiscount).toBe(0);
    expect(r.usedQuotationNo).toBeNull();
  });
});
