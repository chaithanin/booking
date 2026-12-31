import { Router } from "express";
import { prisma } from "../db";
import { hashPassword, needsRehash, requireAuth, signToken, verifyPassword, type AuthedRequest } from "../auth";
import { clientIp, loginIpLimiter, loginUserLimiter, secretIpLimiter } from "../lib/rateLimit";
import { actorOf, recordAudit } from "../lib/auditLog";
import { hasSingleDeviceFlag, newSessionId, sessionStateCache } from "../lib/singleSession";
import { buildAgencyEvent, loginEventId, recordAgencyActivity, type AgencyLoginEvent } from "../lib/agencyActivity";
import { SUSPENDED_CODE, SUSPENDED_MESSAGE } from "../lib/suspension";
import { parseAvatar } from "../lib/avatar";

export const authRouter = Router();

/**
 * POST /api/auth/login — จำกัดการเดารหัส: นับเฉพาะครั้งที่ล้มเหลว ต่อ IP และต่อชื่อผู้ใช้ (ดู lib/rateLimit)
 * เกินโควตาตอบ 429 + Retry-After; ล็อกอินสำเร็จล้างตัวนับของชื่อผู้ใช้นั้น
 */
/**
 * ข้อมูลติดต่อของผู้ใช้เอง (ชื่อเอเจนซี่ / เบอร์ / อีเมล) — ส่งกลับให้เจ้าของบัญชีเท่านั้น (ไม่ส่งให้คนอื่นผ่าน /api/users)
 * ใช้เติมเบอร์/อีเมลของเอเจนซี่ในใบเสนอราคาให้อัตโนมัติ
 */
const ownContact = (u: { agencyName?: string | null; phone?: string | null; email?: string | null }) => ({
  agencyName: u.agencyName ?? null,
  phone: u.phone ?? null,
  email: u.email ?? null,
});

authRouter.post("/api/auth/login", loginIpLimiter.guard(clientIp), async (req, res) => {
  const username = String(req.body?.username ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "").trim();
  if (!username) return res.status(400).json({ error: "Username required" });
  const userKey = `user:${username}`;
  const byUser = loginUserLimiter.check(userKey);
  if (byUser.limited) {
    res.setHeader("Retry-After", String(byUser.retryAfterSec));
    return res.status(429).json({ error: `Too many failed logins for this account. Try again in ${Math.ceil(byUser.retryAfterSec / 60)} minute(s).`, retryAfterSec: byUser.retryAfterSec });
  }

  const user =
    (await prisma.user.findUnique({ where: { id: username } })) ??
    (await prisma.user.findFirst({ where: { name: { equals: username, mode: "insensitive" } } }));

  if (!user || !verifyPassword(password, user.passwordHash)) {
    loginIpLimiter.hit(clientIp(req));
    loginUserLimiter.hit(userKey);
    console.log(JSON.stringify({ severity: "WARNING", message: `login failed for ${username}`, remoteIp: clientIp(req), attemptsForUser: loginUserLimiter.count(userKey) }));
    // ชื่อที่พิมพ์มาบันทึกเฉพาะเมื่อเป็นบัญชีที่มีอยู่จริง — ไม่งั้นอาจเป็นรหัสผ่านที่พิมพ์ผิดช่อง
    void recordAudit({
      action: "auth.login_failed",
      outcome: "failure",
      actor: user ? { uid: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency } : null,
      req,
      summary: user ? `รหัสผ่านไม่ถูกต้อง (${user.id})` : "ชื่อผู้ใช้ไม่พบในระบบ",
      meta: { knownUser: !!user, attemptsForUser: loginUserLimiter.count(userKey) },
    });
    return res.status(401).json({ error: "Invalid username or password" });
  }
  loginUserLimiter.reset(userKey);

  // บัญชีถูกระงับ: ตอบหลังตรวจรหัสผ่านแล้วเท่านั้น (คนที่เดารหัสผิดจะไม่รู้ว่าบัญชีถูกระงับ)
  if (user.suspendedAt) {
    void recordAudit({
      action: "auth.login_failed",
      outcome: "denied",
      actor: { uid: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency },
      req,
      summary: `บัญชีถูกระงับ (${user.id})`,
      meta: { suspended: true },
    });
    return res.status(403).json({ error: SUSPENDED_MESSAGE, code: SUSPENDED_CODE });
  }

  // อัปเกรดรหัสผ่านที่ยังเก็บด้วยต้นทุนแบบเก่า ทำตอนล็อกอินสำเร็จเพราะเป็นจังหวะเดียวที่มีรหัสจริงอยู่ในมือ
  if (needsRehash(user.passwordHash)) {
    prisma.user
      .update({ where: { id: user.id }, data: { passwordHash: hashPassword(password) } })
      .then(() => console.log(`[auth] password hash upgraded for ${user.id}`))
      .catch((e) => console.warn(`[auth] password rehash failed for ${user.id}:`, (e as Error).message));
  }

  // BK-08: แจ้ง Agency Care ว่าเอเจนซี่ล็อกอิน (ไม่รอผล และไม่ทำให้การล็อกอินล้มถ้าส่งไม่ได้)
  if (user.isAgency && !user.isAdmin) {
    const now = new Date();
    void recordAgencyActivity(
      buildAgencyEvent<AgencyLoginEvent>("agency.login", loginEventId(user.id, now.getTime()), { uid: user.id, name: user.name, agencyCode: user.agencyCode }, {}, now),
    );
  }

  const payload = { uid: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency };

  // ล็อกอินได้ทีละเครื่อง: บัญชีที่ผู้ดูแลเปิดธงไว้จะได้รหัสเซสชันใหม่ทุกครั้ง เครื่องเดิมที่ล็อกอินค้างอยู่จึงใช้ต่อไม่ได้
  // ต้องบันทึกให้สำเร็จก่อนออก token — ถ้าบันทึกไม่ได้แล้วออก token ให้ จะมีสองเครื่องใช้ได้พร้อมกัน
  const perm = await prisma.userPermission.findUnique({ where: { userId: user.id }, select: { functions: true } });
  const singleDevice = hasSingleDeviceFlag(perm?.functions);
  let sid: string | undefined;
  let replacedOther = false;
  if (singleDevice) {
    sid = newSessionId();
    replacedOther = !!user.activeSessionId;
    await prisma.user.update({ where: { id: user.id }, data: { activeSessionId: sid } });
    sessionStateCache.invalidate(user.id);
  }

  void recordAudit({
    action: "auth.login", actor: payload, req, summary: `${user.name} เข้าสู่ระบบ${replacedOther ? " (เครื่องเดิมที่ค้างอยู่ถูกเตะออก)" : ""}`,
    ...(singleDevice ? { meta: { singleDevice: true, replacedPreviousSession: replacedOther } } : {}),
  });
  res.json({
    token: signToken(sid ? { ...payload, sid } : payload),
    user: { id: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency, avatar: user.avatar ?? null, ...ownContact(user), ...(user.mustChangePassword ? { mustChangePassword: true } : {}) },
  });
});

authRouter.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.uid } });
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  res.json({ user: { id: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency, avatar: user.avatar ?? null, ...ownContact(user), ...(user.mustChangePassword ? { mustChangePassword: true } : {}) } });
});

/** เจ้าของบัญชีตั้ง/ลบรูปโปรไฟล์ของตัวเอง (body: { avatar: dataUri | null }) */
authRouter.put("/api/auth/avatar", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = parseAvatar(req.body?.avatar);
  if (parsed.ok === false) return res.status(400).json({ error: parsed.error });
  const id = req.user!.uid;
  if (!(await prisma.user.findUnique({ where: { id }, select: { id: true } }))) return res.status(401).json({ error: "Unauthorized" });
  await prisma.user.update({ where: { id }, data: { avatar: parsed.value } });
  void recordAudit({ action: "user.update", actor: actorOf(req.user), req, targetType: "user", targetId: id, summary: parsed.value ? "เปลี่ยนรูปโปรไฟล์ของตัวเอง" : "ลบรูปโปรไฟล์ของตัวเอง", meta: { avatar: parsed.value ? "set" : "removed" } });
  res.json({ status: "success", avatar: parsed.value });
});

/** ผู้ใช้เปลี่ยนรหัสผ่านของตัวเอง — ต้องยืนยันรหัสผ่านเดิม, ใหม่อย่างน้อย 8 ตัวอักษร */
authRouter.post("/api/auth/change-password", requireAuth, secretIpLimiter.guard(clientIp), async (req: AuthedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword ?? "");
  const newPassword = String(req.body?.newPassword ?? "");
  if (newPassword.length < 8) return res.status(400).json({ error: "New password must be at least 8 characters" });
  if (newPassword === currentPassword) return res.status(400).json({ error: "New password must differ from the current password" });
  const user = await prisma.user.findUnique({ where: { id: req.user!.uid } });
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    secretIpLimiter.hit(clientIp(req));
    void recordAudit({ action: "auth.password_changed", outcome: "failure", actor: actorOf(req.user), req, summary: "รหัสผ่านเดิมไม่ถูกต้อง" });
    return res.status(400).json({ error: "Current password is incorrect" });
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(newPassword), mustChangePassword: false } });
  sessionStateCache.invalidate(user.id);
  console.log(`[auth] password changed for ${user.id}`);
  void recordAudit({ action: "auth.password_changed", actor: actorOf(req.user), req, summary: "เปลี่ยนรหัสผ่านของตัวเอง" });
  res.json({ status: "success" });
});
