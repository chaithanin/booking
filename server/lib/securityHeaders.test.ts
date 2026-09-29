import { describe, expect, it, vi, afterEach } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { CSP_FOR_TEST, cspMode, isLargeBodyPath, securityHeaders } from "./securityHeaders";

const run = (isProduction: boolean) => {
  const headers: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => { headers[k] = v; } } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  securityHeaders(isProduction)({} as Request, res, next);
  return { headers, next };
};

afterEach(() => { delete process.env.CSP; });

describe("securityHeaders", () => {
  it("ใส่ header กันฝัง iframe และ sniff ทุกโหมด แล้วเรียก next ต่อ", () => {
    const { headers, next } = run(false);
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(next).toHaveBeenCalledOnce();
  });

  it("ไม่ใส่ CSP และ HSTS ใน dev เพราะ Vite HMR ใช้ eval และ websocket", () => {
    const { headers } = run(false);
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["Strict-Transport-Security"]).toBeUndefined();
  });

  it("production ใส่ CSP และ HSTS", () => {
    const { headers } = run(true);
    expect(headers["Strict-Transport-Security"]).toContain("max-age=");
    expect(headers["Content-Security-Policy"]).toBe(CSP_FOR_TEST);
  });

  it("CSP=report-only รายงานอย่างเดียว ไม่บล็อก", () => {
    process.env.CSP = "report-only";
    const { headers } = run(true);
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["Content-Security-Policy-Report-Only"]).toBe(CSP_FOR_TEST);
  });

  it("CSP=off ปิดได้โดยยังเหลือ header อื่น", () => {
    process.env.CSP = "off";
    const { headers } = run(true);
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["Content-Security-Policy-Report-Only"]).toBeUndefined();
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(cspMode()).toBe("off");
  });

  it("CSP ครอบสิ่งที่หน้าเว็บใช้จริง และปิดสิ่งที่ไม่ควรใช้", () => {
    // ฟอนต์ Google (src/index.css), รูปจาก Cloud Storage และ URL ที่ผู้ใช้ใส่เอง, service worker /sw.js
    expect(CSP_FOR_TEST).toContain("https://fonts.googleapis.com");
    expect(CSP_FOR_TEST).toContain("font-src 'self' data: https://fonts.gstatic.com");
    expect(CSP_FOR_TEST).toContain("img-src 'self' data: blob: https:");
    expect(CSP_FOR_TEST).toContain("worker-src 'self' blob:");
    // สคริปต์ต้องมาจากโดเมนตัวเองเท่านั้น และห้ามถูกฝังใน iframe
    expect(CSP_FOR_TEST).toContain("script-src 'self'");
    expect(CSP_FOR_TEST).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(CSP_FOR_TEST).not.toContain("unsafe-eval");
    expect(CSP_FOR_TEST).toContain("frame-ancestors 'none'");
    expect(CSP_FOR_TEST).toContain("object-src 'none'");
  });
});

describe("isLargeBodyPath", () => {
  it("เส้นทางที่รับไฟล์จริงได้เพดานใหญ่", () => {
    for (const p of [
      "/api/admin/rooms/import",
      "/api/admin/projects",            // สร้างโครงการพร้อมโลโก้
      "/api/admin/projects/abc",        // แก้โลโก้ / site plan
      "/api/admin/buildings/abc",       // รูปตึก / แปลนตึก
      "/api/admin/floors/abc/plan",     // แปลนชั้น
      "/api/admin/room-types/abc",      // รูปแบบห้อง — เคยตกหล่นตอนใช้รายชื่อแบบเขียนมือ
      "/api/admin/floor-plans/abc",
      "/api/room-details/LOVEIT_A_A101",
    ]) {
      expect(isLargeBodyPath(p), p).toBe(true);
    }
  });

  it("เส้นทางที่คนนอกหรือผู้ใช้ทั่วไปยิงได้ ใช้เพดานเล็ก", () => {
    for (const p of ["/api/auth/login", "/api/rooms", "/api/rooms/update", "/api/quotations", "/api/quotation-requests", "/api/users", "/api/queue", "/api/line-notify"]) {
      expect(isLargeBodyPath(p), p).toBe(false);
    }
  });
});
