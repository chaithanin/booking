import { prisma } from "./db";
import { READ_ONLY_MESSAGE, hasReadOnlyFlag, isReadOnlyBlocked } from "./lib/readOnly";
import { PASSWORD_CHANGE_REQUIRED_CODE, PASSWORD_CHANGE_REQUIRED_MESSAGE, isPasswordGateExempt } from "./lib/passwordChange";
import { SESSION_REPLACED_CODE, SESSION_REPLACED_MESSAGE, hasSingleDeviceFlag, isSessionCheckedPath, sessionAllowed, sessionStateCache, type SessionState } from "./lib/singleSession";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

/** sid = รหัสเซสชัน มีเฉพาะ token ของบัญชีที่ตั้งให้ล็อกอินได้ทีละเครื่อง (ดู lib/singleSession.ts) */
export type AuthUser = { uid: string; name: string; isAdmin: boolean; isAgency: boolean; sid?: string };

export function jwtSecret(): string {
  const s = process.env.SESSION_SECRET || process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (at least 16 characters)");
  }
  return "dev-only-insecure-session-secret";
}

// ---------- password hashing (scrypt, no external dependency) ----------

/**
 * ต้นทุนการคำนวณของ scrypt — ค่าเริ่มต้นของ Node คือ N=16384 ซึ่งต่ำกว่าคำแนะนำปัจจุบัน
 * รหัสผ่านที่เก็บไว้เดิมยังใช้ได้ เพราะ N ถูกฝังอยู่ในผลลัพธ์ที่เทียบกัน — ไม่ ตรงกันข้าม
 * scrypt ไม่ได้เก็บ N ไว้ในสตริง จึงต้องเก็บไว้เองเพื่อให้ตรวจรหัสเดิมได้
 * รูปแบบใหม่: <N>$<salt>:<hash>  รูปแบบเดิม: <salt>:<hash> (ถือว่า N=16384)
 */
// N=2^15 ใช้หน่วยความจำ ~33 MB ต่อการคำนวณหนึ่งครั้ง — สูงกว่าเดิม 2 เท่าแต่ยังปลอดภัยกับ instance 512Mi
// (N=2^17 ตามคำแนะนำ OWASP ใช้ ~134 MB ซึ่งเสี่ยง OOM เมื่อมีคนล็อกอินพร้อมกัน)
const SCRYPT_N = Number(process.env.SCRYPT_COST || 1 << 15);
const SCRYPT_KEYLEN = 64;
const LEGACY_N = 1 << 14;
/** scrypt ต้องการ memory ≈ 128 * N * r ไบต์ — ต้องยกเพดานให้พอกับ N ที่ตั้งไว้ */
const scryptOpts = (n: number) => ({ N: n, maxmem: 256 * n * 8 });

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${SCRYPT_N}$${salt}:${scryptSync(password, salt, SCRYPT_KEYLEN, scryptOpts(SCRYPT_N)).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [costPart, rest] = stored.includes("$") ? stored.split("$", 2) : ["", stored];
  const n = costPart ? Number(costPart) : LEGACY_N;
  if (!Number.isInteger(n) || n < 1024) return false;
  const [salt, hash] = rest.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const candidate = scryptSync(password, salt, SCRYPT_KEYLEN, scryptOpts(n));
  return timingSafeEqual(candidate, expected);
}

/** รหัสผ่านนี้ยังใช้ต้นทุนแบบเก่าอยู่ไหม (ใช้เพื่ออัปเกรดตอนผู้ใช้ล็อกอินสำเร็จ) */
export const needsRehash = (stored: string | null | undefined): boolean =>
  !!stored && (!stored.includes("$") || Number(stored.split("$", 1)[0]) < SCRYPT_N);

// ---------- JWT ----------

export function signToken(user: AuthUser): string {  // user.sid (ถ้ามี) ถูกฝังไปใน token
  // อายุ token ตั้งได้ด้วย TOKEN_TTL (เช่น "12h") — สั้นลง = ผู้ที่ถูกถอดสิทธิ์หลุดเร็วขึ้น
  return jwt.sign(user, jwtSecret(), { expiresIn: (process.env.TOKEN_TTL || "7d") as jwt.SignOptions["expiresIn"] });
}

export function readToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, jwtSecret()) as jwt.JwtPayload;
    if (!decoded || typeof decoded.uid !== "string") return null;
    return {
      uid: decoded.uid,
      name: String(decoded.name ?? decoded.uid),
      isAdmin: !!decoded.isAdmin,
      isAgency: !!decoded.isAgency,
      ...(typeof decoded.sid === "string" && decoded.sid ? { sid: decoded.sid } : {}),
    };
  } catch {
    return null;
  }
}

export function getBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) return header.slice(7);
  return undefined;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const user = readToken(getBearer(req));
  if (user) req.user = user;
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = readToken(getBearer(req));
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  req.user = user;
  next();
}

export async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = readToken(getBearer(req));
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  if (!(await isAdminNow(user))) return res.status(403).json({ error: "Forbidden - Admin access required" });
  req.user = user;
  next();
}

/**
 * ตรวจสิทธิ์รายฟังก์ชัน (UserPermission.functions[fnId]) — Admin ผ่านทุกฟังก์ชัน
 * ใช้กับ Room Management: room.view / room.edit / room.price_edit / room.status_edit / room.delete
 */
/**
 * ธง isAdmin ตามฐานข้อมูล ไม่ใช่ตามที่ฝังไว้ใน token
 *
 * token มีอายุ 7 วัน ถ้าอ่าน isAdmin จาก token ผู้ที่ถูกถอดสิทธิ์ Admin หรือถูกลบบัญชี
 * จะยังใช้สิทธิ์เดิมได้จนกว่า token จะหมดอายุ — ผู้ใช้ที่ไม่มีในฐานข้อมูลแล้วคืน false
 */
export async function isAdminNow(user: AuthUser): Promise<boolean> {
  const row = await prisma.user.findUnique({ where: { id: user.uid }, select: { isAdmin: true } });
  return row?.isAdmin === true;
}

/**
 * ธง isAdmin / isAgency ตามฐานข้อมูล ไม่ใช่ตามที่ฝังไว้ใน token
 *
 * token มีอายุ 7 วัน (TOKEN_TTL) ค่าที่ฝังไว้ข้างในจึงเป็นภาพของตอนล็อกอิน ไม่ใช่ตอนนี้
 * ใครที่ถูกถอดสิทธิ์ Admin หรือเพิ่งถูกตั้งเป็นเอเจนซี่ จะยังถูกมองด้วยสิทธิ์เดิมจนกว่า
 * token จะหมดอายุ ถ้าเส้นทางไหนตัดสินใจจากค่าใน token
 *
 * ใช้ตัวนี้ทุกครั้งที่ค่าของธงมีผลต่อการตัดสินสิทธิ์ ส่วนค่าใน token ใช้ได้เฉพาะการแสดงผล
 * บัญชีที่ถูกลบไปแล้วคืน false ทั้งคู่
 */
export async function currentFlags(user: AuthUser): Promise<{ isAdmin: boolean; isAgency: boolean }> {
  const row = await prisma.user.findUnique({ where: { id: user.uid }, select: { isAdmin: true, isAgency: true } });
  return { isAdmin: row?.isAdmin === true, isAgency: row?.isAgency === true };
}

export async function userHasFunction(user: AuthUser, fnId: string): Promise<boolean> {
  const [row, perm] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.uid }, select: { isAdmin: true } }),
    prisma.userPermission.findUnique({ where: { userId: user.uid } }),
  ]);
  if (!row) return false; // บัญชีถูกลบไปแล้วแต่ token ยังไม่หมดอายุ
  if (row.isAdmin) return true;
  const functions = (perm?.functions ?? {}) as Record<string, unknown>;
  return functions[fnId] === true;
}

/**
 * ด่านโหมดตรวจสอบ: ปฏิเสธทุกคำขอที่เปลี่ยนข้อมูล ถ้าผู้ใช้ถูกตั้งเป็นโหมดตรวจสอบ
 *
 * ตั้งไว้ก่อน router ทุกตัว จึงครอบคลุมทุก endpoint รวมถึงอันที่เพิ่มในอนาคต
 * **ไม่ยกเว้นให้ Admin** เพราะโหมดนี้เป็นข้อจำกัดที่ตั้งใจเปิดให้บัญชีนั้นโดยเฉพาะ
 * ไม่ใช่สิทธิ์ที่สิทธิ์อื่นที่สูงกว่าจะมาลบล้างได้
 */
/** สถานะบัญชีที่ด่านระดับ router ต้องใช้ — อ่านครั้งเดียวต่อคำขอ (ผ่านแคช) ทั้งเรื่องเซสชันและการบังคับเปลี่ยนรหัสผ่าน */
async function loadAccountState(uid: string): Promise<SessionState | null> {
  const row = await prisma.user.findUnique({ where: { id: uid }, select: { activeSessionId: true, mustChangePassword: true, permission: { select: { functions: true } } } });
  return row ? { singleDevice: hasSingleDeviceFlag(row.permission?.functions), activeSessionId: row.activeSessionId, mustChangePassword: row.mustChangePassword } : null;
}

/**
 * ด่านล็อกอินได้ทีละเครื่อง: ปฏิเสธ token ของเครื่องที่ถูกแทนด้วยการล็อกอินใหม่ (401 SESSION_REPLACED)
 *
 * ตั้งไว้ก่อน router ทุกตัว ครอบคลุมทุก endpoint รวมที่เพิ่มในอนาคต (เหมือน blockReadOnlyWrites)
 * ใช้กับทุก method รวม GET เพราะเครื่องที่ถูกเตะต้องรู้ตัวทันทีที่โหลดข้อมูลครั้งถัดไป
 * บัญชีที่ไม่เปิดธงไม่โดนอะไร (อ่านจากแคช 5 วินาที ไม่ query ทุกคำขอ)
 */
export async function enforceSingleDevice(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    if (!isSessionCheckedPath(req.path)) return next();
    const user = readToken(getBearer(req));
    if (!user) return next();   // ไม่มี token ของผู้ใช้ (หรือ token เสีย) → ให้ด่านอื่นจัดการ
    const state = await sessionStateCache.get(user.uid, () => loadAccountState(user.uid));
    if (sessionAllowed(state, user.sid)) return next();
    return res.status(401).json({ error: SESSION_REPLACED_MESSAGE, code: SESSION_REPLACED_CODE });
  } catch (e) {
    return next(e);
  }
}

/**
 * ด่านบังคับเปลี่ยนรหัสผ่าน: บัญชีที่ถูกสร้างด้วยรหัสเริ่มต้น (User.mustChangePassword) ใช้ API อื่นไม่ได้จนกว่าจะเปลี่ยนรหัส
 *
 * บังคับที่เซิร์ฟเวอร์ ไม่ใช่แค่หน้าจอ — ไม่งั้นเรียก API ตรงด้วย token ที่ได้จากการล็อกอินก็ข้ามได้
 * ยอมเฉพาะ ล็อกอิน / ดูตัวเอง (/api/auth/me เพื่อให้หน้าจอรู้ว่าต้องเปลี่ยน) / เปลี่ยนรหัสผ่าน
 * ค่า "ต้องเปลี่ยน" อ่านสดจากฐานข้อมูลเสมอก่อนตัดสินบล็อก (แคชใช้เฉพาะตอบว่า "ไม่ต้อง") —
 * ไม่งั้น instance อื่นที่แคชค้างจะบล็อกผู้ใช้ที่เพิ่งเปลี่ยนรหัสสำเร็จไปอีกถึง 5 วินาที
 */
export async function requirePasswordChange(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    if (isPasswordGateExempt(req.path)) return next();
    const user = readToken(getBearer(req));
    if (!user) return next();
    let state = await sessionStateCache.get(user.uid, () => loadAccountState(user.uid));
    if (state?.mustChangePassword) {
      sessionStateCache.invalidate(user.uid);
      state = await sessionStateCache.get(user.uid, () => loadAccountState(user.uid));
    }
    if (!state?.mustChangePassword) return next();
    return res.status(403).json({ error: PASSWORD_CHANGE_REQUIRED_MESSAGE, code: PASSWORD_CHANGE_REQUIRED_CODE });
  } catch (e) {
    return next(e);
  }
}

export async function blockReadOnlyWrites(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    if (!isReadOnlyBlocked(req.method, req.path)) return next();
    const user = readToken(getBearer(req));
    if (!user) return next();   // ไม่ได้ล็อกอินด้วย token ของผู้ใช้ (เช่น integration API) → ให้ด่านอื่นจัดการ
    const perm = await prisma.userPermission.findUnique({ where: { userId: user.uid } });
    if (!hasReadOnlyFlag(perm?.functions as Record<string, unknown> | undefined)) return next();
    return res.status(403).json({ error: READ_ONLY_MESSAGE, code: "READ_ONLY_MODE" });
  } catch (e) {
    return next(e);
  }
}

/**
 * ต้องมีสิทธิ์เมื่อล็อกอินอยู่ แต่ผู้เยี่ยมชมที่ยังไม่ล็อกอินยังเรียกได้
 *
 * ใช้กับข้อมูลที่หน้าสาธารณะแสดงอยู่แล้ว (เช่น รายละเอียดห้องในหน้าขาย)
 * เพื่อปิดช่องที่ผู้ใช้ซึ่งถูกจำกัดสิทธิ์ไว้ยังเรียกได้ โดยไม่ทำให้หน้าสาธารณะพัง
 * ไม่ใช่ด่านกันข้อมูลรั่วสู่ภายนอก — ถ้าต้องการปิดจากคนนอกด้วย ให้ใช้ requireFunction
 */
export function requireFunctionWhenLoggedIn(fnId: string) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = readToken(getBearer(req));
    if (!user) return next();
    if (!(await userHasFunction(user, fnId))) {
      return res.status(403).json({ error: `Forbidden - permission '${fnId}' required` });
    }
    req.user = user;
    next();
  };
}

export function requireFunction(fnId: string) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = readToken(getBearer(req));
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    if (!(await userHasFunction(user, fnId))) {
      return res.status(403).json({ error: `Forbidden - permission '${fnId}' required` });
    }
    req.user = user;
    next();
  };
}
