import type { NextFunction, Response } from "express";
import { prisma } from "../db";
import { getBearer, readToken, type AuthedRequest } from "../auth";

/**
 * ระงับบัญชีเอเจนซี่ชั่วคราว (C-01..C-08 ใน docs/agency-quotation-discount-requirements.md)
 *
 * - ระงับได้เฉพาะบัญชีเอเจนซี่ล้วน (isAgency && !isAdmin) โดย Admin เท่านั้น และระงับตัวเองไม่ได้
 * - ระงับแล้วล็อกอินไม่ได้ และ token เดิมใช้ไม่ได้ทันที: ด่าน blockSuspendedAccounts อยู่หน้า router ทุกตัว
 *   (token มีอายุ 7 วัน จึงต้องเช็คจากฐานข้อมูล ไม่ใช่จากตอนล็อกอิน)
 * - ไม่แตะข้อมูลอื่น: ใบเสนอราคา คำขอส่วนลด สิทธิ์โครงการ และ agencyCode อยู่ครบ เปิดคืนแล้วใช้ต่อได้เลย
 */

export const SUSPENDED_CODE = "ACCOUNT_SUSPENDED";
export const SUSPENDED_MESSAGE = "This account is suspended. Please contact Agency Support.";
export const MAX_SUSPEND_REASON = 500;

/** เหตุผลการระงับ: บังคับกรอก ตัดช่องว่าง ไม่เกิน 500 ตัวอักษร ไม่มีอักขระควบคุม */
export function normalizeSuspendReason(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "reason is required" };
  const v = raw.trim();
  if (!v) return { ok: false, error: "reason is required" };
  if (v.length > MAX_SUSPEND_REASON) return { ok: false, error: `reason must be at most ${MAX_SUSPEND_REASON} characters` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)) return { ok: false, error: "reason must not contain control characters" };
  return { ok: true, value: v };
}

/** ตรวจว่าระงับ/เปิดคืนบัญชีนี้ได้ไหม (ไม่แตะฐานข้อมูล) */
export function suspensionTargetError(
  target: { id: string; isAdmin: boolean; isAgency: boolean; suspendedAt: Date | null } | null,
  callerId: string,
  action: "suspend" | "reactivate",
): { status: number; error: string } | null {
  if (!target) return { status: 404, error: "User not found" };
  if (target.id === callerId) return { status: 400, error: "You cannot suspend or reactivate your own account" };
  if (!target.isAgency || target.isAdmin) return { status: 400, error: "Only agency accounts can be suspended" };
  if (action === "suspend" && target.suspendedAt) return { status: 409, error: "Account is already suspended" };
  if (action === "reactivate" && !target.suspendedAt) return { status: 409, error: "Account is not suspended" };
  return null;
}

// ---------- สถานะสด + cache สั้น ๆ ----------

/**
 * cache ต่อ instance 15 วินาที — กันไม่ให้ทุกคำขอต้องถามฐานข้อมูล
 * instance ที่สั่งระงับล้าง cache ของตัวเองทันที (forgetSuspension) ส่วน instance อื่นตามทันภายใน 15 วินาที
 */
const CACHE_MS = 15_000;
const cache = new Map<string, { suspended: boolean; at: number }>();

export function forgetSuspension(uid: string) {
  cache.delete(uid);
}

export async function isSuspendedNow(uid: string, now: number = Date.now()): Promise<boolean> {
  const hit = cache.get(uid);
  if (hit && now - hit.at < CACHE_MS) return hit.suspended;
  const row = await prisma.user.findUnique({ where: { id: uid }, select: { suspendedAt: true } });
  const suspended = !!row?.suspendedAt;
  cache.set(uid, { suspended, at: now });
  if (cache.size > 5000) cache.clear(); // กันโตไม่จำกัด (บัญชีจริงมีไม่กี่ร้อย)
  return suspended;
}

/**
 * ด่านบัญชีถูกระงับ: คำขอที่มี token ของบัญชีที่ถูกระงับ → 401 ACCOUNT_SUSPENDED ทุก endpoint
 * ตั้งไว้ก่อน router ทุกตัว (เหมือน blockReadOnlyWrites) จึงครอบคลุม endpoint ที่เพิ่มในอนาคตด้วย
 * ไม่มี token / token ใช้ไม่ได้ → ปล่อยให้ด่านของแต่ละ route จัดการตามเดิม
 * ฐานข้อมูลล่ม → ปล่อยผ่าน (ไม่ทำให้ทั้งระบบล่มเพราะด่านนี้) และ log เตือน
 */
export async function blockSuspendedAccounts(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = readToken(getBearer(req));
  if (!user) return next();
  try {
    if (!(await isSuspendedNow(user.uid))) return next();
  } catch (e) {
    console.warn(JSON.stringify({ severity: "WARNING", message: "suspension check failed", user: user.uid, error: (e as Error).message }));
    return next();
  }
  return res.status(401).json({ error: SUSPENDED_MESSAGE, code: SUSPENDED_CODE });
}
