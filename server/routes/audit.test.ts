import { describe, expect, it } from "vitest";
import { CSV_HEADER, buildAuditWhere, csvCell } from "./audit";

describe("csvCell", () => {
  it("กัน formula injection ใน Excel", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });
  it("ครอบเครื่องหมายคำพูดเมื่อมี , \" หรือขึ้นบรรทัดใหม่", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("l1\nl2")).toBe('"l1\nl2"');
  });
  it("แปลง object เป็น JSON และค่าว่างเป็นช่องว่าง", () => {
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(42)).toBe("42");
  });
  it("หัวตารางครบ 11 คอลัมน์", () => {
    expect(CSV_HEADER).toHaveLength(11);
  });
});

describe("buildAuditWhere", () => {
  it("ไม่มีตัวกรอง = where ว่าง", () => {
    expect(buildAuditWhere({})).toEqual({});
  });
  it("ช่วงวันที่ตามเวลาไทย รวมวันสุดท้ายทั้งวัน", () => {
    const w = buildAuditWhere({ from: "2026-12-01", to: "2026-12-02" }) as any;
    expect(w.createdAt.gte.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(w.createdAt.lt.toISOString()).toBe("2026-12-02T17:00:00.000Z");
  });
  it("วันที่ผิดรูปแบบถูกเมินแทนที่จะ throw", () => {
    expect(buildAuditWhere({ from: "yesterday", to: "2026-13-45" })).toEqual({});
  });
  it("action แบบกลุ่มใช้ startsWith และแบบเต็มใช้ค่าตรง", () => {
    expect((buildAuditWhere({ action: "auth" }) as any).action).toEqual({ startsWith: "auth." });
    expect((buildAuditWhere({ action: "auth.login" }) as any).action).toBe("auth.login");
  });
  it("outcome ที่ไม่รู้จักถูกเมิน", () => {
    expect((buildAuditWhere({ outcome: "failure" }) as any).outcome).toBe("failure");
    expect((buildAuditWhere({ outcome: "x" }) as any).outcome).toBeUndefined();
  });
  it("กรองผู้ใช้และค้นหาข้อความ", () => {
    const w = buildAuditWhere({ user: "somchai", q: "QT-001" }) as any;
    expect(w.OR).toHaveLength(2);
    expect(w.AND[0].OR.length).toBeGreaterThanOrEqual(3);
  });
});
