import { Router } from "express";
import { prisma } from "../db";
import { requireAuth, type AuthedRequest } from "../auth";
import { actorOf, recordAudit } from "../lib/auditLog";
import { RateLimiter } from "../lib/rateLimit";
import { signTicket, ssoConfig, ssoRedirectUrl } from "../lib/ssoTicket";

/**
 * SSO ไป Agency Care (Marketing Materials) — บัญชีเอเจนซี่ที่ล็อกอิน Booking อยู่แล้วกดปุ่ม แล้วได้ "ตั๋ว" อายุสั้น
 * ที่ Agency Care แลกเป็นการเข้าสู่ระบบของตัวเอง (ดู lib/ssoTicket.ts)
 *
 * ปิดอยู่จนกว่าจะตั้ง SSO_PRIVATE_KEY และ AGENCY_CARE_SSO_URL — ไม่ตั้ง = 503 ทุกคำขอ ไม่มีผลกับส่วนอื่นของ Booking
 * ไม่แก้ระบบ Authentication เดิม: ใช้ JWT ของ Booking ที่มีอยู่เพื่อยืนยันตัวผู้ขอ แล้วตรวจธงและรหัสเอเจนซี่จากฐานข้อมูลสด
 */
export const ssoRouter = Router();

// ตั๋วหนึ่งใบต่อการกดหนึ่งครั้ง — จำกัดต่อบัญชี กันการรัวขอตั๋ว (ตัวนับแยกต่อ instance ตามหมายเหตุใน rateLimit.ts)
const limiter = new RateLimiter({ max: 10, windowMs: 60_000, message: "Too many sign-in requests, try again in a minute" });

ssoRouter.post("/api/sso/agency-care/ticket", requireAuth, async (req: AuthedRequest, res) => {
  const cfg = ssoConfig();
  if (!cfg) return res.status(503).json({ error: "Single sign-on to Agency Care is not configured" });

  const uid = req.user!.uid;
  const r = limiter.check(uid);
  if (r.limited) { res.setHeader("Retry-After", String(r.retryAfterSec)); return res.status(429).json({ error: "Too many requests", retryAfterSec: r.retryAfterSec }); }
  limiter.hit(uid);

  // ธงและรหัสเอเจนซี่อ่านจากฐานข้อมูลทุกครั้ง ไม่เชื่อค่าใน token (บัญชีที่ถูกถอดสิทธิ์/ลบแล้วต้องขอตั๋วไม่ได้ทันที)
  const row = await prisma.user.findUnique({ where: { id: uid }, select: { id: true, isAgency: true, agencyCode: true } });
  const agencyCode = row?.agencyCode?.trim();
  if (!row || !row.isAgency || !agencyCode) {
    return res.status(403).json({ error: "This account is not linked to an agency" });
  }

  const { ticket, claims } = signTicket({ sub: row.id, agencyCode }, { privateKeyPem: cfg.privateKeyPem, kid: cfg.kid });
  // บันทึกว่าใครขอ (ไม่บันทึกตั๋ว) — ใช้ตรวจย้อนหลังคู่กับฝั่ง Agency Care ที่บันทึกการแลกตั๋วด้วย jti เดียวกัน
  void recordAudit({ action: "auth.sso_ticket", actor: actorOf(req.user), req, targetType: "agency", targetId: agencyCode, summary: "ขอเข้า Agency Care ผ่าน SSO", meta: { jti: claims.jti } });
  console.log(JSON.stringify({ severity: "NOTICE", message: "sso ticket issued", user: row.id, agencyCode, jti: claims.jti }));
  res.setHeader("Cache-Control", "no-store");
  res.json({ ticket, expiresAt: new Date(claims.exp * 1000).toISOString(), redirectUrl: ssoRedirectUrl(cfg.targetUrl, ticket) });
});
