import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { clientIp } from "./rateLimit";

/**
 * Audit log กลาง — บันทึกว่าใครทำอะไรเมื่อไรจากที่ไหน
 * หลักการ: บันทึกไม่สำเร็จต้องไม่ทำให้งานจริงล้ม (กลืน error แล้ว log เตือน) · ไม่เก็บรหัสผ่าน/token/คีย์ใด ๆ
 */

/** รหัสเหตุการณ์ที่ระบบบันทึก (ใช้เป็นตัวกรองในหน้า Audit Log ด้วย) */
export const AUDIT_ACTIONS = {
  "auth.login": "เข้าสู่ระบบ",
  "auth.login_failed": "เข้าสู่ระบบไม่สำเร็จ",
  "auth.password_changed": "เปลี่ยนรหัสผ่านตัวเอง",
  "auth.sso_ticket": "ขอเข้า Agency Care (SSO)",
  "agency.sales_support_requested": "ขอ Sales Support ที่ห้อง (เอเจนซี่)",
  "quotation.create": "ออกใบเสนอราคา",
  "quotation.request": "ขออนุมัติใบเสนอราคา/ส่วนลด",
  "quotation.decision": "อนุมัติ/ปฏิเสธคำขอ",
  "download.pricelist": "ดาวน์โหลด/พิมพ์ Price list",
  "download.quotation": "ดาวน์โหลด/พิมพ์ใบเสนอราคา",
  "download.report": "ดาวน์โหลด/พิมพ์รายงาน",
  "download.export": "Export ข้อมูล",
  "room.status_change": "เปลี่ยนสถานะห้อง",
  "room.update": "แก้ไขข้อมูลห้อง",
  "room.import": "Import ห้อง",
  "room.delete": "ลบห้อง",
  "user.create": "สร้างผู้ใช้",
  "user.update": "แก้ไขผู้ใช้",
  "user.delete": "ลบผู้ใช้",
  "user.suspend": "ระงับบัญชีเอเจนซี่",
  "user.reactivate": "เปิดบัญชีเอเจนซี่คืน",
  "user.sync": "บันทึกรายชื่อผู้ใช้ทั้งชุด",
  "permission.update": "แก้ไขสิทธิ์ผู้ใช้",
  "permission.template": "จัดการ template สิทธิ์",
  "integration.key": "จัดการ API key",
  "audit.export": "ดาวน์โหลด Audit log",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;
export type AuditOutcome = "success" | "failure" | "denied";

/** คีย์ที่ห้ามเก็บลง meta ไม่ว่าชั้นไหน */
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|hash|ticket|private/i;
const MAX_STR = 500;
const MAX_KEYS = 30;
const MAX_DEPTH = 3;
const MAX_ARRAY = 20;

/** ทำ meta ให้ปลอดภัย: ตัดคีย์ลับ, จำกัดความลึก/ขนาด/ความยาว (กัน log บวมและกันรหัสผ่านหลุด) */
export function sanitizeMeta(value: unknown, depth = 0): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.length > MAX_STR ? `${value.slice(0, MAX_STR)}…` : value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((v) => sanitizeMeta(v, depth + 1)) as Prisma.InputJsonValue;
  }
  if (typeof value === "object") {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      if (SECRET_KEY.test(k) || v === undefined) continue;
      out[k] = sanitizeMeta(v, depth + 1);
    }
    return out as Prisma.InputJsonValue;
  }
  return null;
}

const cut = (v: unknown, n: number) => String(v ?? "").slice(0, n);

export type AuditActor = { uid: string; name?: string; isAdmin?: boolean; isAgency?: boolean };

export type AuditInput = {
  action: AuditAction;
  outcome?: AuditOutcome;
  /** ผู้กระทำ (ไม่ส่ง = ไม่ระบุตัวตน เช่น login ที่ผิดชื่อผู้ใช้) */
  actor?: AuditActor | null;
  req?: Request;
  project?: string;
  targetType?: string;
  targetId?: string;
  summary?: string;
  meta?: unknown;
};

/** แปลง input เป็นแถวที่จะเขียน (แยกออกมาเพื่อทดสอบได้โดยไม่ต้องต่อฐานข้อมูล) */
export function buildAuditRow(input: AuditInput): Prisma.AuditLogCreateInput {
  const a = input.actor;
  const ua = input.req?.headers?.["user-agent"];
  return {
    action: input.action,
    outcome: input.outcome ?? "success",
    userId: cut(a?.uid, 100),
    userName: cut(a?.name, 200),
    isAdmin: !!a?.isAdmin,
    isAgency: !!a?.isAgency,
    ip: input.req ? cut(clientIp(input.req), 100) : "",
    userAgent: cut(Array.isArray(ua) ? ua[0] : ua, 300),
    project: cut(input.project, 200),
    targetType: cut(input.targetType, 60),
    targetId: cut(input.targetId, 200),
    summary: cut(input.summary, 500),
    meta: sanitizeMeta(input.meta) ?? undefined,
  };
}

/**
 * เขียน audit log — ไม่ throw และไม่ควร await ในเส้นทางที่ผู้ใช้รออยู่ (ใช้ `void recordAudit(...)`)
 * คืน true เมื่อเขียนสำเร็จ
 */
export async function recordAudit(input: AuditInput): Promise<boolean> {
  try {
    await prisma.auditLog.create({ data: buildAuditRow(input) });
    return true;
  } catch (e) {
    console.warn(JSON.stringify({ severity: "WARNING", message: "audit log write failed", action: input.action, error: (e as Error).message }));
    return false;
  }
}

/** ผู้กระทำจาก token ที่ล็อกอิน */
export const actorOf = (user: { uid: string; name: string; isAdmin: boolean; isAgency: boolean } | undefined | null): AuditActor | null =>
  user ? { uid: user.uid, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency } : null;
