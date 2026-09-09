import { Router } from "express";
import { prisma } from "../db";
import { requireAuth, signToken, verifyPassword, type AuthedRequest } from "../auth";

export const authRouter = Router();

authRouter.post("/api/auth/login", async (req, res) => {
  const username = String(req.body?.username ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "").trim();
  if (!username) return res.status(400).json({ error: "Username required" });

  const user =
    (await prisma.user.findUnique({ where: { id: username } })) ??
    (await prisma.user.findFirst({ where: { name: { equals: username, mode: "insensitive" } } }));

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const payload = { uid: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency };
  res.json({
    token: signToken(payload),
    user: { id: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency },
  });
});

authRouter.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.uid } });
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  res.json({ user: { id: user.id, name: user.name, isAdmin: user.isAdmin, isAgency: user.isAgency } });
});
