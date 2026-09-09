import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "booking_session";
const SESSION_DAYS = 7;

export type Role = "ADMIN" | "CLOSER" | "SALES";
export type SessionUser = { id: string; username: string; name: string; role: Role };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET ต้องตั้งค่าใน .env (อย่างน้อย 16 ตัวอักษร)");
  }
  return "dev-only-insecure-session-secret";
}

// ---------- รหัสผ่าน ----------

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// ---------- โทเค็น session (HMAC-signed, ไม่ต้องพึ่งไลบรารีภายนอก) ----------

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(userId: string): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const payload = `${userId}.${expiresAt.getTime()}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

/** คืน userId ถ้าโทเค็นถูกต้องและยังไม่หมดอายุ ใช้ได้ทั้งใน proxy และ server */
export function readSessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  const expected = sign(`${userId}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(exp) < Date.now()) return null;
  return userId;
}

// ---------- session ----------

export async function setSessionCookie(userId: string) {
  const { token, expiresAt } = createSessionToken(userId);
  (await cookies()).set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** ผู้ใช้ปัจจุบัน (ตรวจกับฐานข้อมูลจริง ไม่ใช่แค่ cookie) */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = readSessionToken(token);
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, name: true, role: true },
  });
  return user ? { ...user, role: user.role as Role } : null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export function hasRole(user: SessionUser | null, roles: Role[]): boolean {
  return !!user && roles.includes(user.role);
}

/** สิทธิ์ตามบทบาท */
export const can = {
  manageMaster: (u: SessionUser | null) => hasRole(u, ["ADMIN"]), // แก้ไข/ลบ โครงการ ยูนิต เอเจนซี่ ลูกค้า
  changeBookingStatus: (u: SessionUser | null) => hasRole(u, ["ADMIN", "CLOSER"]),
  viewReports: (u: SessionUser | null) => hasRole(u, ["ADMIN", "CLOSER"]),
  manageUsers: (u: SessionUser | null) => hasRole(u, ["ADMIN"]),
};
