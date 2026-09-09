import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { optionalAuth, requireAdmin, requireAuth, type AuthedRequest } from "../auth";

export const agencyRouter = Router();

export const PROJECTS_LIST = [
  { id: "loveit", name: "Project LOVEIT", type: "condo", buildings: ["A", "B", "C", "D"], floors: 8 },
  { id: "lumina", name: "Project LUMINA", type: "house", housesCount: 253 },
  { id: "marina", name: "MARINA GOLDEN BAY VICTORIA", type: "condo" },
  { id: "olympus", name: "OLYMPUS CITY GARDEN", type: "condo", buildings: ["APOLLO", "BARCELON", "CORSICA", "DELOS", "EDEN", "FLORENCE"], floors: 8 },
  { id: "harmonia", name: "HARMONIA CITY GARDEN", type: "condo" },
  { id: "cgt", name: "CITY GARDEN TOWER", type: "condo" },
  { id: "other", name: "Other Project", type: "condo" },
];

const toClient = (p: {
  id: string; agencyId: string; projectId: string; status: string; roles: unknown; unitVisibility: unknown;
  assignedBy: string | null; createdAt: Date; updatedAt: Date;
}) => ({
  id: p.id,
  agency_id: p.agencyId,
  project_id: p.projectId,
  status: p.status,
  roles: p.roles,
  unit_visibility: p.unitVisibility,
  assigned_by: p.assignedBy ?? "",
  created_at: p.createdAt.toISOString(),
  updated_at: p.updatedAt.toISOString(),
});

async function activePermission(agencyId: string, projectId: string) {
  return prisma.agencyPermission.findFirst({ where: { agencyId, projectId, status: "active" } });
}

agencyRouter.get("/api/admin/agency-permissions", requireAuth, async (_req, res) => {
  const rows = await prisma.agencyPermission.findMany({ orderBy: [{ agencyId: "asc" }, { projectId: "asc" }] });
  res.json({ status: "success", data: rows.map(toClient) });
});

/** POST — แทนที่ตารางสิทธิ์เอเจนซี่ทั้งหมด (พฤติกรรมเดียวกับระบบเดิม) */
agencyRouter.post("/api/admin/agency-permissions", requireAdmin, async (req, res) => {
  const list = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
  if (!list) return res.status(400).json({ error: "permissions must be an array" });
  await prisma.$transaction(async (tx) => {
    await tx.agencyPermission.deleteMany({});
    for (const p of list) {
      const agencyId = String(p?.agency_id ?? "").toLowerCase().trim();
      const projectId = String(p?.project_id ?? "").toLowerCase().trim();
      if (!agencyId || !projectId) continue;
      await tx.agencyPermission.create({
        data: {
          id: `${agencyId}_${projectId}`,
          agencyId,
          projectId,
          status: p?.status === "disabled" ? "disabled" : "active",
          roles: (Array.isArray(p?.roles) ? p.roles : []) as Prisma.InputJsonValue,
          unitVisibility: (p?.unit_visibility ?? { mode: "ALL" }) as Prisma.InputJsonValue,
          assignedBy: p?.assigned_by ? String(p.assigned_by) : null,
        },
      });
    }
  });
  const total = await prisma.agencyPermission.count();
  res.json({ status: "success", message: "Agency project permissions updated", total_records: total });
});

agencyRouter.get("/api/agency/my-permissions", requireAuth, async (req: AuthedRequest, res) => {
  if (!req.user!.isAgency) return res.json({ status: "success", data: [] });
  const rows = await prisma.agencyPermission.findMany({ where: { agencyId: req.user!.uid, status: "active" } });
  res.json({ status: "success", data: rows.map(toClient) });
});

agencyRouter.get("/api/agency/projects", optionalAuth, async (req: AuthedRequest, res) => {
  const agencyId = String(req.query.agency_id ?? req.user?.uid ?? "").toLowerCase();
  if (!agencyId) return res.status(400).json({ status: "error", message: "agency_id query parameter is required" });
  const assigned = await prisma.agencyPermission.findMany({ where: { agencyId, status: "active" } });
  const data = assigned.map((p) => ({
    ...(PROJECTS_LIST.find((x) => x.id === p.projectId) ?? { id: p.projectId, name: p.projectId, type: "condo" }),
    permission: toClient(p),
  }));
  res.json({ status: "success", agency_id: agencyId, total_assigned: data.length, data });
});

agencyRouter.get("/api/projects/:id", optionalAuth, async (req: AuthedRequest, res) => {
  const projectId = String(req.params.id);
  const agencyId = String(req.query.agency_id ?? req.headers["x-agency-id"] ?? "").toLowerCase();
  if (agencyId && !(await activePermission(agencyId, projectId))) {
    return res.status(403).json({ status: "forbidden", code: 403, error: `403 Forbidden: Agency does not have permission to access project '${projectId}'` });
  }
  const project = PROJECTS_LIST.find((p) => p.id === projectId);
  if (!project) return res.status(404).json({ status: "error", message: "Project not found" });
  const perm = agencyId ? await prisma.agencyPermission.findFirst({ where: { agencyId, projectId } }) : null;
  res.json({ status: "success", data: project, agency_permission: perm ? toClient(perm) : null });
});

agencyRouter.post("/api/project/select", requireAuth, async (req: AuthedRequest, res) => {
  const agencyId = String(req.body?.agency_id ?? "").toLowerCase();
  const projectId = String(req.body?.project_id ?? "loveit");
  const perm = agencyId ? await prisma.agencyPermission.findFirst({ where: { agencyId, projectId } }) : null;
  if (agencyId && req.user!.isAgency && (!perm || perm.status !== "active")) {
    return res.status(403).json({ status: "forbidden", code: 403, error: "403 Forbidden: Selected project is not authorized for this agency" });
  }
  res.json({
    status: "success",
    message: "Project selected successfully",
    current_project_id: projectId,
    agency_id: agencyId || null,
    permissions: perm ? perm.roles : ["view", "download", "reserve", "create_lead", "view_promotion"],
    unit_visibility: perm ? perm.unitVisibility : { mode: "ALL" },
  });
});
