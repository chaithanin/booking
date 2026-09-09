import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { hashPassword, requireAdmin, requireAuth, type AuthedRequest } from "../auth";

export const usersRouter = Router();

const publicUser = (u: { id: string; name: string; isAdmin: boolean; isAgency: boolean }) => ({
  id: u.id,
  name: u.name,
  isAdmin: u.isAdmin,
  isAgency: u.isAgency,
});

usersRouter.get("/api/users", requireAuth, async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  res.json({ status: "success", data: users.map(publicUser) });
});

/**
 * PUT /api/users — แทนที่รายชื่อผู้ใช้ทั้งหมด (พฤติกรรมเดียวกับ saveSalesUsers เดิม)
 * body: { users: [{ id, name, password?, isAdmin?, isAgency? }] }
 * ผู้ใช้ที่ไม่อยู่ในรายการจะถูกลบ ยกเว้นผู้ที่กำลังล็อกอินอยู่
 */
usersRouter.put("/api/users", requireAdmin, async (req: AuthedRequest, res) => {
  const list = Array.isArray(req.body?.users) ? req.body.users : null;
  if (!list) return res.status(400).json({ error: "users must be an array" });

  const me = req.user!.uid;
  const ids: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const raw of list) {
      const id = String(raw?.id ?? "").trim().toLowerCase();
      const name = String(raw?.name ?? "").trim();
      if (!id || !name) continue;
      ids.push(id);
      const password = String(raw?.password ?? "");
      const existing = await tx.user.findUnique({ where: { id } });
      const data = {
        name,
        isAdmin: !!raw?.isAdmin,
        isAgency: !!raw?.isAgency,
        ...(password ? { passwordHash: hashPassword(password) } : {}),
      };
      if (existing) {
        await tx.user.update({ where: { id }, data });
      } else {
        await tx.user.create({ data: { id, ...data, passwordHash: password ? hashPassword(password) : hashPassword(`${id}-${Date.now()}`) } });
      }
    }
    await tx.user.deleteMany({ where: { id: { notIn: [...ids, me] } } });
  });

  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  res.json({ status: "success", data: users.map(publicUser) });
});

usersRouter.post("/api/users", requireAdmin, async (req, res) => {
  const id = String(req.body?.id ?? "").trim().toLowerCase();
  const name = String(req.body?.name ?? "").trim();
  const password = String(req.body?.password ?? "");
  if (!id || !name || !password) return res.status(400).json({ error: "id, name and password are required" });
  if (await prisma.user.findUnique({ where: { id } })) return res.status(409).json({ error: "User ID already exists" });
  const user = await prisma.user.create({
    data: { id, name, passwordHash: hashPassword(password), isAdmin: !!req.body?.isAdmin, isAgency: !!req.body?.isAgency },
  });
  res.status(201).json({ status: "success", data: publicUser(user) });
});

usersRouter.delete("/api/users/:id", requireAdmin, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (id === req.user!.uid) return res.status(400).json({ error: "Cannot delete yourself" });
  try {
    await prisma.user.delete({ where: { id } });
    res.json({ status: "success" });
  } catch {
    res.status(404).json({ error: "User not found" });
  }
});

// ---------- per-user permissions ----------

usersRouter.get("/api/users/:id/permissions", requireAuth, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!req.user!.isAdmin && req.user!.uid !== id) return res.status(403).json({ error: "Forbidden" });
  const perm = await prisma.userPermission.findUnique({ where: { userId: id } });
  res.json({ status: "success", data: perm ? { user_id: id, projects: perm.projects, functions: perm.functions } : null });
});

usersRouter.put("/api/users/:id/permissions", requireAdmin, async (req, res) => {
  const id = String(req.params.id);
  if (!(await prisma.user.findUnique({ where: { id } }))) return res.status(404).json({ error: "User not found" });
  const projects = (req.body?.projects ?? {}) as Prisma.InputJsonValue;
  const functions = (req.body?.functions ?? {}) as Prisma.InputJsonValue;
  const perm = await prisma.userPermission.upsert({
    where: { userId: id },
    update: { projects, functions },
    create: { userId: id, projects, functions },
  });
  res.json({ status: "success", data: { user_id: id, projects: perm.projects, functions: perm.functions } });
});

usersRouter.put("/api/users/permissions/bulk", requireAdmin, async (req, res) => {
  const userIds = Array.isArray(req.body?.userIds) ? (req.body.userIds as string[]) : null;
  if (!userIds) return res.status(400).json({ error: "userIds must be an array" });
  const projects = (req.body?.permissions?.projects ?? {}) as Prisma.InputJsonValue;
  const functions = (req.body?.permissions?.functions ?? {}) as Prisma.InputJsonValue;
  const updated = [];
  for (const id of userIds) {
    if (!(await prisma.user.findUnique({ where: { id } }))) continue;
    const perm = await prisma.userPermission.upsert({
      where: { userId: id },
      update: { projects, functions },
      create: { userId: id, projects, functions },
    });
    updated.push({ user_id: id, projects: perm.projects, functions: perm.functions });
  }
  res.json({ status: "success", message: `Updated permissions for ${updated.length} users`, data: updated });
});
