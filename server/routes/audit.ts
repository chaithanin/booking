import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { requireAuth, requireFunction, type AuthedRequest } from "../auth";
import { RateLimiter } from "../lib/rateLimit";
import { AUDIT_ACTIONS, actorOf, recordAudit, type AuditAction } from "../lib/auditLog";
import { AUDIT_ACTIONS_EN } from "../lib/auditLabelsEn";
import { langOf } from "../lib/lang";
import { localizeText, type Lang } from "../lib/thaiText";

export const auditRouter = Router();

/** ชนิดการดาวน์โหลดที่หน้าเว็บแจ้งมา → รหัสเหตุการณ์ */
const DOWNLOAD_ACTIONS: Record<string, AuditAction> = {
  pricelist: "download.pricelist",
  quotation: "download.quotation",
  report: "download.report",
  export: "download.export",
};
const FORMATS = new Set(["pdf", "print", "excel", "xlsx", "csv", "docx", "image", "json"]);

const downloadLimiter = new RateLimiter({ max: 60, windowMs: 60_000, message: "Too many audit events" });

/**
 * หน้าเว็บแจ้งว่าผู้ใช้ดาวน์โหลด/พิมพ์อะไร — การดาวน์โหลดเกิดฝั่ง browser (สร้างไฟล์เอง) เซิร์ฟเวอร์จึงรู้ได้จากการแจ้งนี้เท่านั้น
 * ผู้กระทำมาจาก token เสมอ; ค่าอื่นเป็นข้อมูลที่ browser รายงาน (ใช้ประกอบการตรวจย้อนหลัง ไม่ใช้ตัดสินสิทธิ์)
 */
auditRouter.post("/api/audit/download", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const r = downloadLimiter.check(user.uid);
  if (r.limited) return res.status(429).json({ error: "Too many requests" });
  downloadLimiter.hit(user.uid);

  const kind = String(req.body?.kind ?? "");
  const action = DOWNLOAD_ACTIONS[kind];
  if (!action) return res.status(400).json({ error: `kind must be one of: ${Object.keys(DOWNLOAD_ACTIONS).join(", ")}` });
  const format = String(req.body?.format ?? "").toLowerCase();
  const project = String(req.body?.project ?? "").trim().slice(0, 200);
  const target = String(req.body?.target ?? "").trim().slice(0, 200);
  const label = String(req.body?.label ?? "").trim().slice(0, 200);

  const ok = await recordAudit({
    action,
    actor: actorOf(user),
    req,
    project,
    targetType: kind,
    targetId: target,
    summary: [AUDIT_ACTIONS[action], label || target, format && `(${format})`].filter(Boolean).join(" "),
    meta: { format: FORMATS.has(format) ? format : undefined, label: label || undefined, source: "client" },
  });
  res.status(ok ? 202 : 503).json(ok ? { status: "accepted" } : { error: "Audit log unavailable" });
});

// ---------- ดูย้อนหลัง (admin.audit) ----------

const MAX_PAGE = 200;
const MAX_EXPORT = 20000;

/** วันที่แบบ YYYY-MM-DD (เวลาไทย UTC+7) → ช่วงเวลา; ไม่ถูกรูปแบบ = ไม่กรอง */
const dayStart = (v: unknown): Date | undefined => {
  const m = /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? new Date(`${String(v)}T00:00:00+07:00`) : undefined;
  return m && !Number.isNaN(m.getTime()) ? m : undefined;
};

export function buildAuditWhere(q: Record<string, unknown>): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  const from = dayStart(q.from);
  const toDay = dayStart(q.to);
  if (from || toDay) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(toDay ? { lt: new Date(toDay.getTime() + 24 * 3600 * 1000) } : {}),
    };
  }
  const action = String(q.action ?? "").trim();
  if (action) {
    // "auth" = ทุกเหตุการณ์ในกลุ่มนั้น, "auth.login" = เฉพาะรหัสนั้น
    where.action = action.includes(".") ? action : { startsWith: `${action}.` };
  }
  const outcome = String(q.outcome ?? "").trim();
  if (["success", "failure", "denied"].includes(outcome)) where.outcome = outcome;
  const user = String(q.user ?? "").trim().slice(0, 100);
  if (user) where.OR = [{ userId: { contains: user, mode: "insensitive" } }, { userName: { contains: user, mode: "insensitive" } }];
  const text = String(q.q ?? "").trim().slice(0, 100);
  if (text) {
    where.AND = [{ OR: [{ summary: { contains: text, mode: "insensitive" } }, { targetId: { contains: text, mode: "insensitive" } }, { project: { contains: text, mode: "insensitive" } }, { ip: { contains: text } }] }];
  }
  return where;
}

const toClient = (r: Prisma.AuditLogGetPayload<object>, lang: Lang = "th") => ({
  id: r.id,
  createdAt: r.createdAt.toISOString(),
  action: r.action,
  actionLabel: (lang === "en" ? AUDIT_ACTIONS_EN : (AUDIT_ACTIONS as Record<string, string>))[r.action] ?? r.action,
  outcome: r.outcome,
  userId: r.userId,
  userName: r.userName,
  isAdmin: r.isAdmin,
  isAgency: r.isAgency,
  ip: r.ip,
  userAgent: r.userAgent,
  project: r.project,
  targetType: r.targetType,
  targetId: r.targetId,
  summary: localizeText(lang, r.summary),
  meta: r.meta,
});

auditRouter.get("/api/admin/audit", requireFunction("admin.audit"), async (req, res) => {
  const where = buildAuditWhere(req.query as Record<string, unknown>);
  const limit = Math.min(MAX_PAGE, Math.max(1, Number(req.query.limit) || 50));
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
  ]);
  const lang = langOf(req);
  res.json({ status: "success", total, page, limit, data: rows.map((r) => toClient(r, lang)), actions: lang === "en" ? AUDIT_ACTIONS_EN : AUDIT_ACTIONS });
});

/** กัน CSV/Excel formula injection: เซลล์ที่ขึ้นต้นด้วย = + - @ ถูกตีความเป็นสูตร */
export const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const CSV_HEADER = ["เวลา", "เหตุการณ์", "รหัส", "ผลลัพธ์", "ผู้ใช้", "ชื่อ", "IP", "โครงการ", "เป้าหมาย", "รายละเอียด", "ข้อมูลเพิ่มเติม"];
export const CSV_HEADER_EN = ["Time", "Event", "Code", "Outcome", "User", "Name", "IP", "Project", "Target", "Details", "Extra data"];

auditRouter.get("/api/admin/audit/export", requireFunction("admin.audit"), async (req: AuthedRequest, res) => {
  const where = buildAuditWhere(req.query as Record<string, unknown>);
  const rows = await prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_EXPORT });
  const lang = langOf(req);
  const lines = [(lang === "en" ? CSV_HEADER_EN : CSV_HEADER).map(csvCell).join(",")];
  for (const r of rows) {
    const c = toClient(r, lang);
    lines.push(
      [c.createdAt, c.actionLabel, c.action, c.outcome, c.userId, c.userName, c.ip, c.project, [c.targetType, c.targetId].filter(Boolean).join(":"), c.summary, c.meta].map(csvCell).join(","),
    );
  }
  // การดึง audit log ก็ต้องถูกบันทึก (ใครดึงข้อมูลอะไรออกไป)
  void recordAudit({ action: "audit.export", actor: actorOf(req.user), req, summary: `ดาวน์โหลด Audit log ${rows.length} แถว`, meta: { rows: rows.length, truncated: rows.length >= MAX_EXPORT, filter: req.query } });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(`\uFEFF${lines.join("\r\n")}\r\n`);
});
