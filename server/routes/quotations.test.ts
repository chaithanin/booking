import { describe, expect, it } from "vitest";
import { maskQuotation, toClient, PRIVATE_QUOTATION_FIELDS } from "./quotations";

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
