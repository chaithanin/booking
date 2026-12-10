import { createHash, randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db";
import { RateLimiter } from "./rateLimit";

/**
 * Integration API — การยืนยันตัวตนด้วย API key (Bearer) สำหรับระบบภายนอก เช่น Agency Care
 *   - คีย์รูปแบบ  bk_live_<43 ตัวอักษร base64url>  แสดงครั้งเดียวตอนสร้าง เก็บใน DB เฉพาะ SHA-256
 *   - ทุกคีย์มี scope จำกัดสิ่งที่อ่านได้ ค่าเริ่มต้นไม่รวมข้อมูลลูกค้า (read:units:pii)
 *   - จำกัด 600 คำขอ / นาที ต่อคีย์
 */
export const INTEGRATION_SCOPES = [
  { id: "read:projects", label: "Projects & unit counts" },
  { id: "read:units", label: "Units (status, price, quota, agency, sale — no customer data)" },
  { id: "read:units:pii", label: "Customer name / phone on units" },
  { id: "read:events", label: "Booking status-change events (for agency sales sync)" },
  { id: "read:agencies", label: "Sales summary per agency" },
  { id: "read:quotations", label: "Issued quotations" },
  { id: "read:quotations:pii", label: "Customer name on quotations" },
  { id: "read:agency-users", label: "Agency login accounts, their Agency Care code and assigned projects (no passwords, no customer data)" },
] as const;
export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number]["id"];
/** read:agency-users ไม่อยู่ในค่าเริ่มต้น — ต้องเลือกให้คีย์ของ Agency Care เองตอนสร้าง */
export const DEFAULT_SCOPES: IntegrationScope[] = ["read:projects", "read:units", "read:events", "read:agencies", "read:quotations"];

export const KEY_PREFIX = "bk_live_";
export const hashKey = (key: string) => createHash("sha256").update(key.trim()).digest("hex");
export function generateKey(): { key: string; prefix: string; keyHash: string } {
  const key = `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { key, prefix: key.slice(0, KEY_PREFIX.length + 8), keyHash: hashKey(key) };
}
export const normalizeScopes = (raw: unknown): IntegrationScope[] => {
  const valid = new Set<string>(INTEGRATION_SCOPES.map((s) => s.id));
  const list = Array.isArray(raw) ? raw.map(String) : [];
  return [...new Set(list.filter((s) => valid.has(s)))] as IntegrationScope[];
};

export interface IntegrationRequest extends Request {
  apiKey?: { id: string; name: string; scopes: IntegrationScope[] };
}

const limiter = new RateLimiter({ max: 600, windowMs: 60_000, message: "Rate limit: 600 requests per minute per API key" });
const lastTouch = new Map<string, number>();

/** middleware: ต้องมี API key ที่เปิดใช้อยู่และมี scope ที่ระบุ */
export function requireApiKey(scope: IntegrationScope) {
  return async (req: IntegrationRequest, res: Response, next: NextFunction) => {
    const header = String(req.headers.authorization ?? "");
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : String(req.headers["x-api-key"] ?? "").trim();
    if (!token || !token.startsWith(KEY_PREFIX)) return res.status(401).json({ error: "Missing API key. Send Authorization: Bearer bk_live_..." });
    const row = await prisma.integrationKey.findUnique({ where: { keyHash: hashKey(token) } });
    if (!row || !row.enabled || row.revokedAt) return res.status(401).json({ error: "Invalid or revoked API key" });
    const scopes = normalizeScopes(row.scopes);
    if (!scopes.includes(scope)) return res.status(403).json({ error: `API key lacks scope '${scope}'`, scopes });
    const r = limiter.check(row.id);
    if (r.limited) { res.setHeader("Retry-After", String(r.retryAfterSec)); return res.status(429).json({ error: "Rate limit exceeded", retryAfterSec: r.retryAfterSec }); }
    limiter.hit(row.id);
    res.setHeader("X-RateLimit-Remaining", String(r.remaining - 1));
    // บันทึกการใช้งานล่าสุด (ไม่เกิน 1 ครั้ง / นาที ต่อคีย์ เพื่อไม่ให้เขียน DB ทุกคำขอ)
    const now = Date.now();
    if (now - (lastTouch.get(row.id) ?? 0) > 60_000) {
      lastTouch.set(row.id, now);
      prisma.integrationKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date(), useCount: { increment: 1 } } }).catch(() => {});
    }
    req.apiKey = { id: row.id, name: row.name, scopes };
    next();
  };
}
