import { prisma } from "./db";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

export type AuthUser = { uid: string; name: string; isAdmin: boolean; isAgency: boolean };

export function jwtSecret(): string {
  const s = process.env.SESSION_SECRET || process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (at least 16 characters)");
  }
  return "dev-only-insecure-session-secret";
}

// ---------- password hashing (scrypt, no external dependency) ----------

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// ---------- JWT ----------

export function signToken(user: AuthUser): string {
  return jwt.sign(user, jwtSecret(), { expiresIn: "7d" });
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

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = readToken(getBearer(req));
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  if (!user.isAdmin) return res.status(403).json({ error: "Forbidden - Admin access required" });
  req.user = user;
  next();
}

/**
 * ตรวจสิทธิ์รายฟังก์ชัน (UserPermission.functions[fnId]) — Admin ผ่านทุกฟังก์ชัน
 * ใช้กับ Room Management: room.view / room.edit / room.price_edit / room.status_edit / room.delete
 */
export async function userHasFunction(user: AuthUser, fnId: string): Promise<boolean> {
  if (user.isAdmin) return true;
  const perm = await prisma.userPermission.findUnique({ where: { userId: user.uid } });
  const functions = (perm?.functions ?? {}) as Record<string, unknown>;
  return functions[fnId] === true;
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
