import type { NextFunction, Request, Response } from "express";

/**
 * HTTP security headers — เดิมไม่มีเลย
 *
 * ที่สำคัญที่สุดคือ frame-ancestors/X-Frame-Options (กันเว็บอื่นฝัง iframe แล้วหลอกให้กด)
 * และ CSP ซึ่งจำกัดว่าหน้าเว็บโหลดสคริปต์จากที่ไหนได้ — สำคัญเป็นพิเศษเพราะโทเค็นเก็บใน
 * localStorage ถ้ามีช่อง XSS ขึ้นมาวันหนึ่งจะกลายเป็นยึดบัญชีทันที
 *
 * ตั้ง CSP=off เพื่อปิด หรือ CSP=report-only เพื่อรายงานอย่างเดียวไม่บล็อก (ใช้ตอนตรวจว่ามีอะไรพัง)
 */

/** ที่มาของทรัพยากรที่หน้าเว็บใช้จริง */
const CSP_DIRECTIVES = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  // รูปห้องมาจากหลายที่และผู้ใช้ใส่ URL เองได้ จึงอนุญาต https ทั้งหมด แต่ยังกัน http และ scheme อื่น
  "img-src 'self' data: blob: https:",
  // Tailwind และ framer-motion เขียน style ลง element ตรง ๆ จึงต้องมี unsafe-inline
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "script-src 'self'",
  "connect-src 'self' https://storage.googleapis.com",
  // service worker (/sw.js) และ worker ที่ jsPDF สร้างจาก blob
  "worker-src 'self' blob:",
].join("; ");

export type CspMode = "on" | "off" | "report-only";

export const cspMode = (): CspMode => {
  const v = String(process.env.CSP ?? "").trim().toLowerCase();
  if (v === "off") return "off";
  if (v === "report-only" || v === "report") return "report-only";
  return "on";
};

/**
 * ใน dev เซิร์ฟเวอร์ Vite ใช้ eval และ websocket ของ HMR ซึ่ง CSP จะบล็อก
 * จึงใส่ CSP เฉพาะ production ส่วน header อื่นใส่ทุกโหมด
 */
export function securityHeaders(isProduction: boolean) {
  const mode = cspMode();
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    if (isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      if (mode === "on") res.setHeader("Content-Security-Policy", CSP_DIRECTIVES);
      else if (mode === "report-only") res.setHeader("Content-Security-Policy-Report-Only", CSP_DIRECTIVES);
    }
    next();
  };
}

export const CSP_FOR_TEST = CSP_DIRECTIVES;


/**
 * เส้นทางที่ยอมให้ส่ง body ใหญ่ได้ (อัปโหลดรูป/แปลน/นำเข้าห้อง)
 *
 * ทุกเส้นทางใต้ /api/admin ต้องมีสิทธิ์อยู่แล้ว ส่วน /api/room-details ต้องมีสิทธิ์ room.images
 * ใช้ prefix กว้าง ๆ แทนการไล่รายชื่อทีละอัน เพราะรายชื่อที่ตกหล่นจะทำให้การอัปโหลดพังแบบเงียบ ๆ
 */
export const isLargeBodyPath = (path: string): boolean =>
  path.startsWith("/api/admin/") || path.startsWith("/api/room-details/");
