import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ prisma: { auditLog: { create: vi.fn() } } }));

import { prisma } from "../db";
import { buildAuditRow, recordAudit, sanitizeMeta, AUDIT_ACTIONS } from "./auditLog";

const req = (headers: Record<string, string> = {}, ip = "203.0.113.9") =>
  ({ headers, ip, socket: { remoteAddress: ip } }) as unknown as import("express").Request;

describe("sanitizeMeta", () => {
  it("ตัดคีย์ที่เป็นความลับทุกชั้น", () => {
    const out = sanitizeMeta({ ok: 1, password: "x", nested: { apiKey: "k", token: "t", keep: "v" }, list: [{ secret: "s", a: 1 }] }) as Record<string, any>;
    expect(out.ok).toBe(1);
    expect(out.password).toBeUndefined();
    expect(out.nested.apiKey).toBeUndefined();
    expect(out.nested.token).toBeUndefined();
    expect(out.nested.keep).toBe("v");
    expect(out.list[0].secret).toBeUndefined();
    expect(out.list[0].a).toBe(1);
  });

  it("จำกัดความยาวสตริง จำนวนคีย์ ขนาดอาร์เรย์ และความลึก", () => {
    expect((sanitizeMeta("x".repeat(2000)) as string).length).toBeLessThan(600);
    const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(sanitizeMeta(many) as object).length).toBe(30);
    expect((sanitizeMeta(Array.from({ length: 100 }, (_, i) => i)) as unknown[]).length).toBe(20);
    const deep = sanitizeMeta({ a: { b: { c: { d: 1 } } } }) as any;
    expect(deep.a.b.c).toBe("[truncated]");
  });

  it("ค่าว่าง/ไม่ใช่ตัวเลขจำกัดจะกลายเป็น null ไม่ throw", () => {
    expect(sanitizeMeta(undefined)).toBeNull();
    expect(sanitizeMeta(NaN)).toBeNull();
    expect(sanitizeMeta(new Date("2026-01-02T03:04:05Z"))).toBe("2026-01-02T03:04:05.000Z");
  });
});

describe("buildAuditRow", () => {
  it("ใส่ผู้กระทำ IP และ user-agent จากคำขอ", () => {
    const row = buildAuditRow({
      action: "quotation.create",
      actor: { uid: "u1", name: "Somchai", isAdmin: false, isAgency: true },
      req: req({ "user-agent": "Mozilla/5.0" }),
      project: "Project LOVEIT",
      targetType: "quotation",
      targetId: "QT-1",
      summary: "ออกใบ",
    });
    expect(row).toMatchObject({ action: "quotation.create", outcome: "success", userId: "u1", userName: "Somchai", isAgency: true, ip: "203.0.113.9", userAgent: "Mozilla/5.0", project: "Project LOVEIT", targetId: "QT-1" });
  });

  it("ไม่มีผู้กระทำ = ไม่ระบุตัวตน และตัดความยาวทุกช่อง", () => {
    const row = buildAuditRow({ action: "auth.login_failed", outcome: "failure", summary: "x".repeat(900), targetId: "y".repeat(900) });
    expect(row.userId).toBe("");
    expect(String(row.summary).length).toBe(500);
    expect(String(row.targetId).length).toBe(200);
    expect(row.ip).toBe("");
  });

  it("ทุก action ที่ระบบรู้จักมีป้ายภาษาไทย", () => {
    for (const [k, v] of Object.entries(AUDIT_ACTIONS)) expect(v, k).toBeTruthy();
  });
});

describe("recordAudit", () => {
  it("เขียนสำเร็จคืน true", async () => {
    (prisma.auditLog.create as any).mockResolvedValueOnce({});
    await expect(recordAudit({ action: "auth.login", actor: { uid: "u1" } })).resolves.toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it("ฐานข้อมูลล้มต้องไม่ throw (งานจริงต้องไม่ล้มเพราะ audit)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    (prisma.auditLog.create as any).mockRejectedValueOnce(new Error("db down"));
    await expect(recordAudit({ action: "auth.login" })).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
