import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { currentFlags, hashPassword, requireAdmin, requireAuth, requireFunction, userHasFunction, type AuthedRequest } from "../auth";
import { forgetSuspension, normalizeSuspendReason, suspensionTargetError } from "../lib/suspension";
import { buildAccountEvent, recordAgencyActivity } from "../lib/agencyActivity";
import { READ_ONLY_FUNCTION } from "../lib/readOnly";
import { SINGLE_DEVICE_FUNCTION, sessionStateCache } from "../lib/singleSession";
import { FUNCTION_IDS, PERMISSION_TEMPLATES } from "../../src/services/userPermission";
import { normalizeAgencyCode } from "../lib/agencyUsers";
import { actorOf, recordAudit } from "../lib/auditLog";
import { parseAvatar } from "../lib/avatar";
import { agencyContactError, missingAgencyContact, parseContact, type ContactFields } from "../../src/lib/userContact";

export const usersRouter = Router();

/**
 * มีแต่ Admin ที่ตั้ง/ถอดธง isAdmin ได้
 *
 * isAdmin ผ่านทุกด่านสิทธิ์ (userHasFunction) ถ้าใครมี admin.users แล้วตั้ง isAdmin ให้ตัวเองได้
 * สิทธิ์ "จัดการผู้ใช้" ก็เท่ากับสิทธิ์ Admin เต็ม ซึ่งเปิดทางยกระดับสิทธิ์
 */
const ADMIN_FLAG_DENIED = "Forbidden - only an admin can grant or revoke admin rights";
/**
 * การผูกบัญชีกับรหัสเอเจนซี่ (agencyCode) = ให้บัญชีนั้นเข้าข้อมูลของเอเจนซี่รายนั้นใน Agency Care ผ่าน SSO
 * จึงเป็นสิทธิ์ระดับเดียวกับการตั้งธง Admin — มีแต่ Admin ที่ตั้ง/เปลี่ยน/ล้างได้
 */
const AGENCY_CODE_DENIED = "Forbidden - only an admin can link an account to an agency code";

/** รับเฉพาะคีย์ที่เป็น function id ที่ระบบรู้จัก (รวมธงโหมดตรวจสอบ) และค่าที่เป็น boolean */
function sanitizeFunctions(raw: unknown): Prisma.InputJsonValue {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (FUNCTION_IDS.has(k) || k === READ_ONLY_FUNCTION || k === SINGLE_DEVICE_FUNCTION) out[k] = v === true;
  }
  return out;
}

/** ขอบเขตโครงการ: { [projectId]: { enabled?: boolean, buildings?: { [name]: boolean } } } */
function sanitizeProjects(raw: unknown): Prisma.InputJsonValue {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, { enabled: boolean; buildings: Record<string, boolean> }> = {};
  for (const [id, cfg] of Object.entries(raw as Record<string, unknown>).slice(0, 200)) {
    if (!cfg || typeof cfg !== "object") continue;
    const c = cfg as { enabled?: unknown; buildings?: unknown };
    const buildings: Record<string, boolean> = {};
    if (c.buildings && typeof c.buildings === "object" && !Array.isArray(c.buildings)) {
      for (const [b, on] of Object.entries(c.buildings as Record<string, unknown>).slice(0, 200)) buildings[String(b).slice(0, 100)] = on !== false;
    }
    out[String(id).slice(0, 200)] = { enabled: c.enabled !== false, buildings };
  }
  return out;
}

const publicUser = (u: { id: string; name: string; isAdmin: boolean; isAgency: boolean; agencyCode?: string | null; avatar?: string | null; agencyName?: string | null; phone?: string | null; email?: string | null; suspendedAt?: Date | null; suspendReason?: string | null }) => ({
  id: u.id,
  name: u.name,
  isAdmin: u.isAdmin,
  isAgency: u.isAgency,
  agencyCode: u.agencyCode ?? null,
  suspendedAt: u.suspendedAt ? u.suspendedAt.toISOString() : null,
  suspendReason: u.suspendReason ?? null,
  avatar: u.avatar ?? null,
  agencyName: u.agencyName ?? null,
  phone: u.phone ?? null,
  email: u.email ?? null,
});

/**
 * รายชื่อผู้ใช้ — ชื่อเซลส์ใช้ในช่อง "ผู้ขาย" ตอนทำรายการ จึงยังเปิดให้ผู้ใช้ทั่วไปอ่านได้
 * แต่ไม่บอกว่าใครเป็น Admin (ช่วยเล็งเป้าเดารหัสผ่าน) เว้นแต่ผู้เรียกจัดการผู้ใช้ได้เอง
 */
usersRouter.get("/api/users", requireAuth, async (req: AuthedRequest, res) => {
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  const canUsers = await userHasFunction(req.user!, "admin.users");
  const full = canUsers || (await userHasFunction(req.user!, "admin.permissions"));
  // ข้อมูลติดต่อ (ชื่อเอเจนซี่/เบอร์/อีเมล) เป็นข้อมูลส่วนบุคคล — ส่งให้เฉพาะผู้ดูแลผู้ใช้ (admin.users) เท่านั้น
  res.json({
    status: "success",
    data: users.map((u) => {
      const pub = publicUser(u);
      if (full) {
        if (canUsers) return pub;
        const { agencyName: _n, phone: _p, email: _e, ...rest } = pub;
        return rest;
      }
      const { agencyCode: _omit, avatar: _avatar, agencyName: _n, phone: _p, email: _e, suspendedAt: _s, suspendReason: _r, ...rest } = pub;
      return { ...rest, isAdmin: false };
    }),
  });
});

/**
 * PUT /api/users — แทนที่รายชื่อผู้ใช้ทั้งหมด (พฤติกรรมเดียวกับ saveSalesUsers เดิม)
 * body: { users: [{ id, name, password?, isAdmin?, isAgency? }] }
 * ผู้ใช้ที่ไม่อยู่ในรายการจะถูกลบ ยกเว้นผู้ที่กำลังล็อกอินอยู่
 */
usersRouter.put("/api/users", requireFunction("admin.users"), async (req: AuthedRequest, res) => {
  const list = Array.isArray(req.body?.users) ? req.body.users : null;
  if (!list) return res.status(400).json({ error: "users must be an array" });

  const me = req.user!.uid;
  // ธง Admin ต้องอ่านจากฐานข้อมูล ไม่ใช่จาก token — ไม่งั้นคนที่เพิ่งถูกถอดสิทธิ์ Admin
  // แต่ยังมีสิทธิ์ admin.users อยู่ จะตั้งคนอื่น (หรือสร้างบัญชีใหม่) เป็น Admin ได้จนกว่า token จะหมดอายุ
  const callerIsAdmin = (await currentFlags(req.user!)).isAdmin;

  // ตั้งรหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว เท่ากับหน้าเปลี่ยนรหัสผ่านของผู้ใช้เอง (ไม่แตะแถวที่ไม่ได้ตั้งรหัสใหม่)
  const short = list.find((raw: { password?: unknown }) => {
    const pw = String(raw?.password ?? "");
    return pw.length > 0 && pw.length < 8;
  });
  if (short) return res.status(400).json({ error: `Password for "${String(short.id ?? "")}" must be at least 8 characters` });

  // รหัสเอเจนซี่: ถ้าส่งมา ต้องถูกรูปแบบ (ไม่ส่ง = ไม่แตะค่าเดิม)
  const codes = new Map<string, string | null>();
  for (const raw of list) {
    if (raw?.agencyCode === undefined) continue;
    const parsed = normalizeAgencyCode(raw.agencyCode);
    if (parsed.ok === false) return res.status(400).json({ error: `${parsed.error} (user "${String(raw?.id ?? "")}")` });
    codes.set(String(raw?.id ?? "").trim().toLowerCase(), parsed.value);
  }

  // ข้อมูลติดต่อ: ถ้าส่งมา ต้องถูกรูปแบบ (ไม่ส่ง = ไม่แตะค่าเดิม)
  const contacts = new Map<string, { value: ContactFields }>();
  for (const raw of list) {
    const parsed = parseContact(raw);
    if (parsed.ok === false) return res.status(400).json({ error: `${parsed.error} (user "${String(raw?.id ?? "")}")` });
    contacts.set(String(raw?.id ?? "").trim().toLowerCase(), { value: parsed.value });
  }

  const before = new Map((await prisma.user.findMany({ select: { id: true, isAdmin: true, isAgency: true, agencyCode: true, agencyName: true, phone: true, email: true } })).map((u) => [u.id, u]));

  // บัญชี Agency ต้องมีชื่อเอเจนซี่ เบอร์โทร และอีเมลครบ — บังคับเมื่อสร้างใหม่ เปลี่ยนเป็น Agency หรือแก้ข้อมูลติดต่อของบัญชีนั้น
  // (หน้าจอส่งรายชื่อทั้งชุดกลับมาทุกครั้ง บัญชี Agency เก่าที่ยังไม่มีข้อมูลและไม่ได้ถูกแตะ จึงไม่ทำให้การบันทึกคนอื่นล้ม)
  for (const raw of list) {
    const id = String(raw?.id ?? "").trim().toLowerCase();
    if (!id || !String(raw?.name ?? "").trim() || !raw?.isAgency) continue;
    const existing = before.get(id);
    const given = contacts.get(id)?.value ?? {};
    const effective = {
      agencyName: given.agencyName !== undefined ? given.agencyName : existing?.agencyName ?? null,
      phone: given.phone !== undefined ? given.phone : existing?.phone ?? null,
      email: given.email !== undefined ? given.email : existing?.email ?? null,
    };
    const isAdminAfter = callerIsAdmin ? !!raw?.isAdmin : existing?.isAdmin ?? false;
    const touched = !existing || !existing.isAgency
      || effective.agencyName !== (existing.agencyName ?? null) || effective.phone !== (existing.phone ?? null) || effective.email !== (existing.email ?? null);
    if (!touched) continue;
    const missing = missingAgencyContact({ isAgency: true, isAdmin: isAdminAfter, ...effective });
    if (missing.length) return res.status(400).json({ error: `${agencyContactError(missing)} (user "${id}")` });
  }

  // ผู้เรียกที่ไม่ใช่ Admin ต้องส่งธง isAdmin ให้ตรงกับค่าที่เป็นอยู่ ไม่งั้นปฏิเสธทั้งคำขอ
  if (!callerIsAdmin) {
    const current = new Map((await prisma.user.findMany({ select: { id: true, isAdmin: true, agencyCode: true } })).map((u) => [u.id, u]));
    for (const raw of list) {
      const id = String(raw?.id ?? "").trim().toLowerCase();
      if (!id) continue;
      if (!!raw?.isAdmin !== (current.get(id)?.isAdmin ?? false)) return res.status(403).json({ error: ADMIN_FLAG_DENIED });
      // ส่งรหัสเอเจนซี่มาได้ แต่ต้องเท่าเดิมเป๊ะ (หน้าจอส่งรายการทั้งชุดกลับมาทุกครั้ง)
      if (codes.has(id) && codes.get(id) !== (current.get(id)?.agencyCode ?? null)) return res.status(403).json({ error: AGENCY_CODE_DENIED });
    }
  }

  const passwordSet = new Set<string>();
  const ids: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const raw of list) {
      const id = String(raw?.id ?? "").trim().toLowerCase();
      const name = String(raw?.name ?? "").trim();
      if (!id) continue;
      // แถวที่ข้อมูลไม่ครบให้ข้ามแบบไม่แตะต้อง — ต้องนับใน ids ไม่งั้น deleteMany ด้านล่างจะลบผู้ใช้คนนั้นทิ้ง
      ids.push(id);
      if (!name) continue;
      const password = String(raw?.password ?? "");
      const existing = await tx.user.findUnique({ where: { id } });
      const data = {
        name,
        isAdmin: callerIsAdmin ? !!raw?.isAdmin : (existing?.isAdmin ?? false),
        isAgency: !!raw?.isAgency,
        ...(codes.has(id) ? { agencyCode: codes.get(id) } : {}),
        ...(contacts.get(id)?.value ?? {}),
        ...(password ? { passwordHash: hashPassword(password) } : {}),
      };
      if (password) passwordSet.add(id);
      if (existing) {
        await tx.user.update({ where: { id }, data });
      } else {
        await tx.user.create({ data: { id, ...data, passwordHash: password ? hashPassword(password) : hashPassword(`${id}-${Date.now()}`) } });
      }
    }
    await tx.user.deleteMany({ where: { id: { notIn: [...ids, me] } } });
  });

  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  // บันทึกเฉพาะส่วนที่เปลี่ยนจริง (หน้าจอส่งรายชื่อทั้งชุดกลับมาทุกครั้ง)
  const after = new Map(users.map((u) => [u.id, u]));
  const created = users.filter((u) => !before.has(u.id)).map((u) => u.id);
  const removed = [...before.keys()].filter((id) => !after.has(id));
  const flagChanges = users
    .filter((u) => before.has(u.id) && (before.get(u.id)!.isAdmin !== u.isAdmin || before.get(u.id)!.isAgency !== u.isAgency || (before.get(u.id)!.agencyCode ?? null) !== (u.agencyCode ?? null)))
    .map((u) => ({ id: u.id, isAdmin: u.isAdmin, isAgency: u.isAgency, agencyCode: u.agencyCode }));
  const passwordChanged = [...passwordSet].filter((id) => before.has(id));
  // บันทึกเฉพาะ "ใครถูกแก้ข้อมูลติดต่อ" ไม่เก็บเบอร์/อีเมลลงบันทึกกิจกรรม
  const contactChanged = users
    .filter((u) => before.has(u.id) && (["agencyName", "phone", "email"] as const).some((k) => (before.get(u.id)![k] ?? null) !== (u[k] ?? null)))
    .map((u) => u.id);
  if (created.length || removed.length || flagChanges.length || passwordChanged.length || contactChanged.length) {
    void recordAudit({
      action: "user.sync",
      actor: actorOf(req.user),
      req,
      targetType: "user",
      summary: `บันทึกผู้ใช้: เพิ่ม ${created.length}, ลบ ${removed.length}, เปลี่ยนสิทธิ์/ธง ${flagChanges.length}, ตั้งรหัสผ่านใหม่ ${passwordChanged.length}, แก้ข้อมูลติดต่อ ${contactChanged.length}`,
      meta: { created, removed, flagChanges, passwordChanged, contactChanged },
    });
  }
  res.json({ status: "success", data: users.map(publicUser) });
});

usersRouter.post("/api/users", requireFunction("admin.users"), async (req: AuthedRequest, res) => {
  const id = String(req.body?.id ?? "").trim().toLowerCase();
  const name = String(req.body?.name ?? "").trim();
  const password = String(req.body?.password ?? "");
  if (!id || !name || !password) return res.status(400).json({ error: "id, name and password are required" });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
  if (!!req.body?.isAdmin && !(await currentFlags(req.user!)).isAdmin) return res.status(403).json({ error: ADMIN_FLAG_DENIED });
  const code = normalizeAgencyCode(req.body?.agencyCode);
  if (code.ok === false) return res.status(400).json({ error: code.error });
  if (code.value && !(await currentFlags(req.user!)).isAdmin) return res.status(403).json({ error: AGENCY_CODE_DENIED });
  const contact = parseContact(req.body);
  if (contact.ok === false) return res.status(400).json({ error: contact.error });
  const missingContact = missingAgencyContact({ isAgency: !!req.body?.isAgency, isAdmin: !!req.body?.isAdmin, ...contact.value });
  if (missingContact.length) return res.status(400).json({ error: agencyContactError(missingContact) });
  if (await prisma.user.findUnique({ where: { id } })) return res.status(409).json({ error: "User ID already exists" });

  // บทบาท (template สิทธิ์) ตั้งพร้อมสร้างบัญชีได้ — ชื่อต้องตรงกับ PERMISSION_TEMPLATES (เช่น "Sales")
  // การให้สิทธิ์ต้องมีสิทธิ์ admin.permissions ด้วย (admin.users อย่างเดียวสร้างบัญชีเปล่าได้เท่านั้น)
  // และบทบาทที่มีฟังก์ชัน admin.* ให้ได้เฉพาะ Admin — ไม่งั้นผู้จัดการผู้ใช้ยกสิทธิ์ตัวเองผ่านบัญชีที่สร้างใหม่ได้
  const templateName = req.body?.permissionTemplate;
  let templateFunctions: Prisma.InputJsonValue | null = null;
  if (templateName !== undefined && templateName !== null && templateName !== "") {
    const tpl = Object.hasOwn(PERMISSION_TEMPLATES, String(templateName)) ? PERMISSION_TEMPLATES[String(templateName)] : undefined;
    if (!tpl) return res.status(400).json({ error: `Unknown permission template "${String(templateName)}"` });
    if (!(await userHasFunction(req.user!, "admin.permissions"))) return res.status(403).json({ error: "Forbidden - permission 'admin.permissions' required to assign a role" });
    const privileged = Object.entries(tpl.functions).some(([k, v]) => v && k.startsWith("admin."));
    if (privileged && !(await currentFlags(req.user!)).isAdmin) return res.status(403).json({ error: "Forbidden - only an admin can assign a role that includes Administration functions" });
    templateFunctions = sanitizeFunctions(tpl.functions);
  }

  const user = await prisma.user.create({
    data: {
      id, name, passwordHash: hashPassword(password), isAdmin: !!req.body?.isAdmin, isAgency: !!req.body?.isAgency, agencyCode: code.value, mustChangePassword: req.body?.mustChangePassword === true, ...contact.value,
      // โครงการว่าง = เข้าได้ทุกโครงการ (เหมือนผู้ใช้ที่ยังไม่เคยตั้งขอบเขต) จำกัดโครงการต่อได้ในหน้า User Permissions
      ...(templateFunctions ? { permission: { create: { projects: {}, functions: templateFunctions } } } : {}),
    },
  });
  void recordAudit({ action: "user.create", actor: actorOf(req.user), req, targetType: "user", targetId: user.id, summary: `สร้างผู้ใช้ ${user.id}${templateFunctions ? ` (บทบาท ${String(templateName)})` : ""}`, meta: { isAdmin: user.isAdmin, isAgency: user.isAgency, agencyCode: user.agencyCode, mustChangePassword: user.mustChangePassword, hasContact: !!(user.agencyName || user.phone || user.email), ...(templateFunctions ? { permissionTemplate: String(templateName) } : {}) } });
  res.status(201).json({ status: "success", data: publicUser(user) });
});

/** ผู้ดูแลตั้ง/ลบรูปโปรไฟล์ของบัญชีอื่น (body: { avatar: dataUri | null }) — เจ้าของบัญชีตั้งเองได้ที่ PUT /api/auth/avatar */
usersRouter.put("/api/users/:id/avatar", requireFunction("admin.users"), async (req: AuthedRequest, res) => {
  const id = String(req.params.id).trim().toLowerCase();
  const parsed = parseAvatar(req.body?.avatar);
  if (parsed.ok === false) return res.status(400).json({ error: parsed.error });
  if (!(await prisma.user.findUnique({ where: { id }, select: { id: true } }))) return res.status(404).json({ error: "User not found" });
  await prisma.user.update({ where: { id }, data: { avatar: parsed.value } });
  void recordAudit({ action: "user.update", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: parsed.value ? `เปลี่ยนรูปโปรไฟล์ของ ${id}` : `ลบรูปโปรไฟล์ของ ${id}`, meta: { avatar: parsed.value ? "set" : "removed" } });
  res.json({ status: "success", data: { id, avatar: parsed.value } });
});

usersRouter.delete("/api/users/:id", requireFunction("admin.users"), async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (id === req.user!.uid) return res.status(400).json({ error: "Cannot delete yourself" });
  try {
    await prisma.user.delete({ where: { id } });
    void recordAudit({ action: "user.delete", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: `ลบผู้ใช้ ${id}` });
    res.json({ status: "success" });
  } catch {
    res.status(404).json({ error: "User not found" });
  }
});

// ---------- ระงับ / เปิดคืนบัญชีเอเจนซี่ (C-01..C-07) ----------

/**
 * POST /api/users/:id/suspend { reason } — Admin เท่านั้น (อ่านธงจากฐานข้อมูล) ระงับได้เฉพาะบัญชีเอเจนซี่ล้วน
 * บัญชีถูกเตะออกทันทีที่ instance นี้ และภายใน ~15 วินาทีที่ instance อื่น (lib/suspension) ข้อมูลอื่นไม่ถูกแตะ
 */
usersRouter.post("/api/users/:id/suspend", requireAdmin, async (req: AuthedRequest, res) => {
  const id = String(req.params.id).trim().toLowerCase();
  const reason = normalizeSuspendReason(req.body?.reason);
  if (reason.ok === false) return res.status(400).json({ error: reason.error });
  const target = await prisma.user.findUnique({ where: { id } });
  const bad = suspensionTargetError(target, req.user!.uid, "suspend");
  if (bad) return res.status(bad.status).json({ error: bad.error });
  const now = new Date();
  // updateMany + เงื่อนไข suspendedAt: null กันกดซ้อนกันสองคน (คนหลังได้ 409)
  const { count } = await prisma.user.updateMany({ where: { id, suspendedAt: null }, data: { suspendedAt: now, suspendedBy: req.user!.uid, suspendReason: reason.value } });
  if (!count) return res.status(409).json({ error: "Account is already suspended" });
  forgetSuspension(id);
  void recordAudit({ action: "user.suspend", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: `ระงับบัญชี ${id}`, meta: { reason: reason.value } });
  void recordAgencyActivity(buildAccountEvent("agency.account_suspended", { uid: target!.id, name: target!.name, agencyCode: target!.agencyCode }, { id: req.user!.uid, name: req.user!.name }, reason.value, now));
  const user = await prisma.user.findUnique({ where: { id } });
  res.json({ status: "success", data: publicUser(user!) });
});

/** POST /api/users/:id/reactivate — Admin เท่านั้น ล้างการระงับ บัญชีล็อกอินได้ทันที */
usersRouter.post("/api/users/:id/reactivate", requireAdmin, async (req: AuthedRequest, res) => {
  const id = String(req.params.id).trim().toLowerCase();
  const target = await prisma.user.findUnique({ where: { id } });
  const bad = suspensionTargetError(target, req.user!.uid, "reactivate");
  if (bad) return res.status(bad.status).json({ error: bad.error });
  const now = new Date();
  const { count } = await prisma.user.updateMany({ where: { id, suspendedAt: { not: null } }, data: { suspendedAt: null, suspendedBy: null, suspendReason: null } });
  if (!count) return res.status(409).json({ error: "Account is not suspended" });
  forgetSuspension(id);
  void recordAudit({ action: "user.reactivate", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: `เปิดบัญชี ${id} คืน`, meta: { suspendedAt: target!.suspendedAt, reason: target!.suspendReason } });
  void recordAgencyActivity(buildAccountEvent("agency.account_reactivated", { uid: target!.id, name: target!.name, agencyCode: target!.agencyCode }, { id: req.user!.uid, name: req.user!.name }, null, now));
  const user = await prisma.user.findUnique({ where: { id } });
  res.json({ status: "success", data: publicUser(user!) });
});

// ---------- per-user permissions ----------

usersRouter.get("/api/users/:id/permissions", requireAuth, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  // userHasFunction() อ่าน isAdmin จากฐานข้อมูลให้อยู่แล้ว จึงไม่ต้องดูธงใน token ซ้ำ
  if (req.user!.uid !== id && !(await userHasFunction(req.user!, "admin.permissions"))) return res.status(403).json({ error: "Forbidden" });
  const perm = await prisma.userPermission.findUnique({ where: { userId: id } });
  res.json({ status: "success", data: perm ? { user_id: id, projects: perm.projects, functions: perm.functions } : null });
});

usersRouter.put("/api/users/:id/permissions", requireFunction("admin.permissions"), async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!(await prisma.user.findUnique({ where: { id } }))) return res.status(404).json({ error: "User not found" });
  const projects = sanitizeProjects(req.body?.projects);
  const functions = sanitizeFunctions(req.body?.functions);
  const perm = await prisma.userPermission.upsert({
    where: { userId: id },
    update: { projects, functions },
    create: { userId: id, projects, functions },
  });
  sessionStateCache.invalidate(id);   // เปิด/ปิดธงล็อกอินได้ทีละเครื่องมีผลทันทีบน instance นี้
  void recordAudit({ action: "permission.update", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: `แก้ไขสิทธิ์ผู้ใช้ ${id}`, meta: { projects: perm.projects, functions: perm.functions } });
  res.json({ status: "success", data: { user_id: id, projects: perm.projects, functions: perm.functions } });
});

usersRouter.put("/api/users/permissions/bulk", requireFunction("admin.permissions"), async (req: AuthedRequest, res) => {
  const userIds = Array.isArray(req.body?.userIds) ? (req.body.userIds as string[]) : null;
  if (!userIds) return res.status(400).json({ error: "userIds must be an array" });
  const projects = sanitizeProjects(req.body?.permissions?.projects);
  const functions = sanitizeFunctions(req.body?.permissions?.functions);
  const updated = [];
  for (const id of userIds) {
    if (!(await prisma.user.findUnique({ where: { id } }))) continue;
    const perm = await prisma.userPermission.upsert({
      where: { userId: id },
      update: { projects, functions },
      create: { userId: id, projects, functions },
    });
    sessionStateCache.invalidate(id);
    updated.push({ user_id: id, projects: perm.projects, functions: perm.functions });
  }
  void recordAudit({ action: "permission.update", actor: actorOf(req.user), req, targetType: "user", targetId: updated.map((u) => u.user_id).join(", "), summary: `แก้ไขสิทธิ์ผู้ใช้หลายคน (${updated.length} คน)`, meta: { users: updated.map((u) => u.user_id), projects, functions } });
  res.json({ status: "success", message: `Updated permissions for ${updated.length} users`, data: updated });
});

// ---------- permission templates (custom) ----------
// preset templates อยู่ในโค้ดฝั่ง client (PERMISSION_TEMPLATES); ตารางนี้เก็บ template ที่ผู้ดูแลสร้างเพิ่มเอง

const canManagePermissions = requireFunction("admin.permissions");

usersRouter.get("/api/admin/permission-templates", canManagePermissions, async (_req, res) => {
  const rows = await prisma.permissionTemplate.findMany({ orderBy: { name: "asc" } });
  res.json({ status: "success", data: rows.map((t) => ({ id: t.id, name: t.name, description: t.description, projects: t.projects, functions: t.functions, createdBy: t.createdBy, updatedAt: t.updatedAt.toISOString() })) });
});

/** POST body: { name, description?, projects?, functions } — ชื่อซ้ำ = อัปเดตทับ */
usersRouter.post("/api/admin/permission-templates", canManagePermissions, async (req: AuthedRequest, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: "name required" });
  const description = String(req.body?.description ?? "").trim().slice(0, 300);
  const functions = sanitizeFunctions(req.body?.functions);
  const projects = sanitizeProjects(req.body?.projects);
  const row = await prisma.permissionTemplate.upsert({
    where: { name },
    update: { description, functions, projects },
    create: { name, description, functions, projects, createdBy: req.user?.uid ?? "" },
  });
  void recordAudit({ action: "permission.template", actor: actorOf(req.user), req, targetType: "permission_template", targetId: row.id, summary: `บันทึก template สิทธิ์ "${row.name}"`, meta: { event: "upsert", functions, projects } });
  res.status(201).json({ status: "success", data: { id: row.id, name: row.name, description: row.description, projects: row.projects, functions: row.functions } });
});

usersRouter.delete("/api/admin/permission-templates/:id", canManagePermissions, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.permissionTemplate.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Template not found" });
  await prisma.permissionTemplate.delete({ where: { id } });
  void recordAudit({ action: "permission.template", actor: actorOf(req.user), req, targetType: "permission_template", targetId: id, summary: `ลบ template สิทธิ์ "${existing.name}"`, meta: { event: "delete" } });
  res.json({ status: "success" });
});
