import { describe, expect, it } from "vitest";
import { buildAgencyMatcher, normalizeAgencyKey } from "./agencyMatch.mjs";

describe("agency name matching", () => {
  it("normalizes punctuation, case and company suffixes", () => {
    expect(normalizeAgencyKey("Promistar Co.,LTD")).toBe("promistar");
    expect(normalizeAgencyKey("Promistar Co., Ltd.")).toBe("promistar");
    expect(normalizeAgencyKey("PROMISTAR COMPANY LIMITED")).toBe("promistar");
    expect(normalizeAgencyKey("บริษัท สยาม เอสเตท จำกัด")).toBe("สยามเอสเตท");
    expect(normalizeAgencyKey("Siam Best Property")).toBe("siambestproperty");
    expect(normalizeAgencyKey("Ltd")).toBe("ltd"); // ไม่เหลืออะไรหลังตัด → ใช้ค่าเดิม
  });
  it("matches by code, exact name, then normalized name; refuses ambiguous keys", () => {
    const match = buildAgencyMatcher([
      { id: "1", code: "AG-001", name: "Promistar Co., Ltd." },
      { id: "2", code: "AG-002", name: "Siam Estate" },
      { id: "3", code: "AG-003", name: "Blue Sky Co., Ltd." },
      { id: "4", code: "AG-004", name: "Blue Sky Limited" },
    ]);
    expect(match("ag-001")).toMatchObject({ agency: { id: "1" }, how: "code" });
    expect(match("siam estate")).toMatchObject({ agency: { id: "2" }, how: "name" });
    expect(match("Promistar Co.,LTD")).toMatchObject({ agency: { id: "1" }, how: "normalized" });
    expect(match("PROMISTAR")).toMatchObject({ agency: { id: "1" }, how: "normalized" });
    expect(match("Blue Sky")).toBeNull(); // สองรายมีคีย์เดียวกัน → ไม่เดา
    expect(match("kjjjj")).toBeNull();
    expect(match("")).toBeNull();
  });
});
