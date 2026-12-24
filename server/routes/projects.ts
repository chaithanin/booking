import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth, requireFunction, type AuthedRequest } from "../auth";
import { inspectDataUri, persistAsset } from "../lib/storage";
import { canonicalProjectName, disambiguateRoomCodes, normalizeImportRow, normalizeStatus } from "../lib/rooms";
import { onlySent } from "../lib/partialBody";
import { checkProject } from "../lib/projectCheck";
import { planReferenceFor } from "../lib/loveitPlanData";
import { langOf } from "../lib/lang";
import {
  DEFAULT_PROJECT_SETTINGS, PROJECT_TYPES, bookingStatusFromUnified, buildingResolver, countUnits, defaultFloorPrefix, floorLabel, generateUnitCodes,
  checkCombines, copyPlanShapes, formatCombines, unitCodeShapeWarning, isNonSellableUnit, normalizeSettings, parseCombines, planRoomTypesFromRooms, sanitizeShapes, suggestProjectCode, summarizeTypeByFloor, summarizeTypeUsage, unifiedStatus, type PlanShape,
} from "../lib/projects";

/**
 * Project Management API
 *   โครงการ → อาคาร → ชั้น → ห้อง, แปลนชั้นแบบคลิกได้ (พิกัดห้อง), แบบห้อง (template), ตั้งค่า, โคลน, แดชบอร์ด
 *   ห้องยังอยู่ในตาราง Room เดิม (ผูกด้วยชื่อโครงการ/ตึก/ชั้น) → Matrix / Booking เดิมไม่เปลี่ยน
 * สิทธิ์: project.view (ดู) / project.manage (แก้ไข) — Admin ผ่านทุกอย่าง
 */
export const projectsRouter = Router();

const view = requireFunction("project.view");
const manage = requireFunction("project.manage");

const str = (max: number) => z.string().trim().max(max);
const asset = z.string().max(20 * 1024 * 1024).optional(); // data URI หรือ URL

const projectBody = z.object({
  name: str(120).min(1),
  code: str(30).min(1).regex(/^[A-Za-z0-9_-]+$/, "Project code: letters, numbers, - and _ only"),
  type: z.enum(PROJECT_TYPES).default("Condo"),
  developer: str(120).default(""),
  location: str(200).default(""),
  address: str(500).default(""),
  description: str(4000).default(""),
  status: z.enum(["active", "inactive"]).default("active"),
  logo: asset,
  logoThumb: asset,
  settings: z.record(z.string(), z.unknown()).optional(),
  sortOrder: z.coerce.number().int().optional(),
});

const buildingBody = z.object({
  name: str(60).min(1),
  code: str(30).default(""),
  type: str(60).default(""),
  floorsCount: z.coerce.number().int().min(0).max(300).default(0),
  unitsPerFloor: z.coerce.number().int().min(0).max(500).default(0),
  status: z.enum(["active", "inactive"]).default("active"),
  image: asset,
  plan: asset,
  sortOrder: z.coerce.number().int().optional(),
  /** สร้างชั้น 1..floorsCount ให้ทันที */
  createFloors: z.boolean().optional(),
});

const floorBody = z.object({
  number: z.coerce.number().int().min(-5).max(300),
  label: str(20).optional(),
  prefix: str(20).optional(),
  unitsCount: z.coerce.number().int().min(0).max(500).default(0),
  sortOrder: z.coerce.number().int().optional(),
});

const floorsBulkBody = z.object({ from: z.coerce.number().int().min(-5).max(300), to: z.coerce.number().int().min(-5).max(300), unitsCount: z.coerce.number().int().min(0).max(500).default(0) });

const unitsBody = z.object({
  prefix: str(20).optional(),
  units: z.coerce.number().int().min(0).max(500).optional(),
  start: z.coerce.number().int().min(0).max(9999).optional(),
  pad: z.coerce.number().int().min(0).max(6).optional(),
  separator: str(3).optional(),
  /** ระบุเลขห้องเองแทนการสร้างอัตโนมัติ */
  codes: z.array(str(30)).max(500).optional(),
  roomTypeId: str(40).optional(),
  quota: z.enum(["", "TC", "TQ", "FQ"]).optional(),
  dryRun: z.boolean().optional(),
});

const planBody = z.object({
  file: z.string().min(1).max(20 * 1024 * 1024),
  source: z.string().max(20 * 1024 * 1024).optional(),
  width: z.coerce.number().int().min(0).max(20000).default(0),
  height: z.coerce.number().int().min(0).max(20000).default(0),
  shapes: z.unknown().optional(),
});

const roomTypeBody = z.object({
  name: str(60).min(1),
  sqm: z.coerce.number().min(0).max(100000).default(0),
  bedrooms: z.coerce.number().int().min(0).max(50).default(0),
  bathrooms: z.coerce.number().int().min(0).max(50).default(0),
  standardPrice: z.coerce.number().min(0).default(0),
  description: str(2000).default(""),
  image: asset,
  /** แบบห้องที่เอามารวมกัน คั่นด้วย "+" เช่น "TYPE 007 + TYPE 008" — ว่าง = แบบเดี่ยว */
  combinesTypes: str(400).optional(),
  sortOrder: z.coerce.number().int().optional(),
});

const bad = (res: { status: (n: number) => { json: (b: unknown) => unknown } }, err: z.ZodError) => res.status(400).json({ error: err.issues[0]?.message || "Invalid input", details: err.flatten() });
const who = (req: AuthedRequest) => (req.user ? req.user.name || req.user.uid : "");

/** รับไฟล์แนบ: ตรวจชนิด/ขนาด แล้วเก็บ (GCS หรือ inline) — คืน undefined = ไม่ได้ส่งมา, "" = ล้างค่า */
async function storeAsset(prefix: string, key: string, value: string | undefined): Promise<string | undefined> {
  if (value === undefined) return undefined;
  const v = value.trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v) || v.startsWith("/")) return v.slice(0, 2000);
  if (!inspectDataUri(v)) throw new Error("Unsupported file: use PNG, JPG, WebP or PDF up to 15 MB");
  return persistAsset(prefix, key, v);
}

const roomsOf = (name: string) => ({ project: { equals: name, mode: "insensitive" as const } });

/** ตึก MAIN เก็บในตาราง Room เป็นค่าว่าง (โครงการที่ไม่มีหลายตึก) */
const buildingNameOf = (name: string) => (name === "MAIN" ? "" : name);

/** สรุปจำนวนห้องของทุกโครงการจากตาราง Room (ครั้งเดียว ไม่ query ต่อโครงการ) */
async function unitCountsByProject(): Promise<Map<string, ReturnType<typeof countUnits>>> {
  const rows = await prisma.room.findMany({ select: { project: true, status: true, note: true, type: true } });
  const grouped = new Map<string, { status: string; note: string; type: string }[]>();
  for (const r of rows) {
    const k = r.project.trim().toLowerCase();
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k)!.push(r);
  }
  const out = new Map<string, ReturnType<typeof countUnits>>();
  for (const [k, list] of grouped) out.set(k, countUnits(list));
  return out;
}

const projectOut = (p: Prisma.ProjectGetPayload<Record<string, never>>) => ({
  id: p.id, name: p.name, code: p.code, type: p.type, developer: p.developer, location: p.location, address: p.address, description: p.description,
  logoUrl: p.logoUrl, logoThumbUrl: p.logoThumbUrl || p.logoUrl, status: p.status, settings: normalizeSettings(p.settings), sitePlanUrl: p.sitePlanUrl,
  sitePlanShapes: p.sitePlanShapes, sortOrder: p.sortOrder, createdBy: p.createdBy, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
});

/**
 * สร้างแถว Project/Building/Floor ให้โครงการที่มีอยู่แล้วในตาราง Room แต่ยังไม่มีในระบบ Project Management
 * (รันครั้งแรก / หลัง import ห้องโครงการใหม่) — ไม่แตะข้อมูลห้อง
 */
export async function syncProjectsFromRooms(createdBy = "system"): Promise<{ projects: number; buildings: number; floors: number }> {
  const existing = await prisma.project.findMany({ select: { id: true, name: true, code: true } });
  const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p]));
  const codes = new Set(existing.map((p) => p.code.toUpperCase()));
  const groups = await prisma.room.groupBy({ by: ["project", "building", "floor"], _count: { _all: true } });
  let projects = 0;
  let buildings = 0;
  let floors = 0;
  const projectNames = [...new Set(groups.map((g) => g.project.trim()).filter(Boolean))];
  let order = existing.length;
  for (const name of projectNames) {
    if (byName.has(name.toLowerCase())) continue;
    let code = suggestProjectCode(name) || `P${order + 1}`;
    let n = 2;
    while (codes.has(code.toUpperCase())) code = `${suggestProjectCode(name).slice(0, 16)}-${n++}`;
    codes.add(code.toUpperCase());
    const inactive = /NO\s*ACTIVE|INACTIVE/i.test(name);
    const p = await prisma.project.create({ data: { name, code, status: inactive ? "inactive" : "active", sortOrder: order++, createdBy, settings: DEFAULT_PROJECT_SETTINGS as unknown as Prisma.InputJsonValue } });
    byName.set(name.toLowerCase(), p);
    projects++;
  }
  // อาคาร + ชั้น จากข้อมูลห้อง
  const allBuildings = await prisma.building.findMany({ select: { id: true, projectId: true, name: true } });
  const bKey = (pid: string, name: string) => `${pid}::${name.trim().toLowerCase()}`;
  const bMap = new Map(allBuildings.map((b) => [bKey(b.projectId, b.name), b.id]));
  const allFloors = await prisma.floor.findMany({ select: { buildingId: true, label: true } });
  const fSet = new Set(allFloors.map((f) => `${f.buildingId}::${f.label}`));
  const perBuilding = new Map<string, Set<string>>();
  for (const g of groups) {
    const p = byName.get(g.project.trim().toLowerCase());
    if (!p) continue;
    const bName = g.building.trim() || "MAIN";
    const k = bKey(p.id, bName);
    if (!perBuilding.has(k)) perBuilding.set(k, new Set());
    if (g.floor.trim()) perBuilding.get(k)!.add(g.floor.trim());
  }
  for (const [k, floorSet] of perBuilding) {
    const [projectId, lower] = k.split("::");
    let buildingId = bMap.get(k);
    const floorLabels = [...floorSet].sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0) || a.localeCompare(b));
    if (!buildingId) {
      const g = groups.find((x) => byName.get(x.project.trim().toLowerCase())?.id === projectId && (x.building.trim() || "MAIN").toLowerCase() === lower);
      const name = g ? g.building.trim() || "MAIN" : lower.toUpperCase();
      const b = await prisma.building.create({ data: { projectId, name, code: name.replace(/^BUILDING\s+/i, "").slice(0, 30), floorsCount: floorLabels.length, sortOrder: bMap.size } });
      buildingId = b.id;
      bMap.set(k, b.id);
      buildings++;
    }
    let order2 = 0;
    for (const label of floorLabels) {
      if (fSet.has(`${buildingId}::${label}`)) { order2++; continue; }
      const number = parseInt(label) || order2 + 1;
      await prisma.floor.create({ data: { buildingId, number, label, prefix: defaultFloorPrefix(number), sortOrder: order2++ } });
      fSet.add(`${buildingId}::${label}`);
      floors++;
    }
  }
  return { projects, buildings, floors };
}

// ---------- ข้อมูลโครงการสำหรับหน้าขาย (แท็บโครงการ / แปลนคลิกได้) — ต้องล็อกอินก่อน ----------

/** รายชื่อโครงการ (เฉพาะข้อมูลทะเบียน + โลโก้) — ใช้สร้างแท็บโครงการในหน้าขาย */
projectsRouter.get("/api/projects", requireAuth, async (req: AuthedRequest, res) => {
  const includeInactive = String(req.query.all ?? "") === "1" && !!req.user;
  const rows = await prisma.project.findMany({ where: includeInactive ? {} : { status: "active" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  res.json({
    status: "success",
    data: rows.map((p) => ({ id: p.id, name: p.name, code: p.code, type: p.type, logoThumbUrl: p.logoThumbUrl || p.logoUrl, logoUrl: p.logoUrl, status: p.status, settings: normalizeSettings(p.settings), hasSitePlan: !!p.sitePlanUrl })),
  });
});

/** แปลนชั้นล่าสุดของโครงการ (ทุกตึก/ชั้น หรือกรอง) + สถานะห้อง — หน้าขายใช้ระบายสีและคลิกห้อง */
projectsRouter.get("/api/floor-plans", requireAuth, async (req: AuthedRequest, res) => {
  const projectName = String(req.query.project ?? "").trim();
  const projectId = String(req.query.projectId ?? "").trim();
  if (!projectName && !projectId) return res.status(400).json({ error: "project or projectId required" });
  const project = await prisma.project.findFirst({ where: projectId ? { id: projectId } : { name: { equals: projectName, mode: "insensitive" } } });
  if (!project) return res.json({ status: "success", data: { project: null, buildings: [], plans: [] } });
  const buildings = await prisma.building.findMany({ where: { projectId: project.id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { floors: { orderBy: [{ sortOrder: "asc" }, { number: "asc" }] } } });
  const plans = await prisma.floorPlan.findMany({ where: { projectId: project.id }, orderBy: [{ floorId: "asc" }, { version: "desc" }] });
  // เฉพาะเวอร์ชันล่าสุดของแต่ละชั้น
  const latest = new Map<string, (typeof plans)[number]>();
  for (const p of plans) {
    const key = p.floorId ?? `b:${p.buildingId ?? ""}`;
    if (!latest.has(key)) latest.set(key, p);
  }
  res.json({
    status: "success",
    data: {
      project: { id: project.id, name: project.name, code: project.code, logoThumbUrl: project.logoThumbUrl || project.logoUrl, sitePlanUrl: project.sitePlanUrl, sitePlanShapes: project.sitePlanShapes },
      buildings: buildings.map((b) => ({ id: b.id, name: b.name, code: b.code, planUrl: b.planUrl, imageUrl: b.imageUrl, floors: b.floors.map((f) => ({ id: f.id, number: f.number, label: f.label, layoutUrl: f.layoutUrl, unitsCount: f.unitsCount })) })),
      plans: [...latest.values()].map((p) => ({ id: p.id, buildingId: p.buildingId, floorId: p.floorId, version: p.version, fileUrl: p.fileUrl, mime: p.mime, width: p.width, height: p.height, shapes: p.shapes, updatedAt: p.updatedAt.toISOString() })),
    },
  });
});

// ---------- โครงการ ----------

projectsRouter.get("/api/admin/projects", view, async (req: AuthedRequest, res) => {
  if (String(req.query.sync ?? "1") !== "0") await syncProjectsFromRooms(who(req) || "system");
  const [rows, counts, buildings, floors] = await Promise.all([
    prisma.project.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    unitCountsByProject(),
    prisma.building.groupBy({ by: ["projectId"], _count: { _all: true } }),
    prisma.floor.findMany({ select: { building: { select: { projectId: true } } } }),
  ]);
  const bCount = new Map(buildings.map((b) => [b.projectId, b._count._all]));
  const fCount = new Map<string, number>();
  for (const f of floors) fCount.set(f.building.projectId, (fCount.get(f.building.projectId) ?? 0) + 1);
  const plans = await prisma.floorPlan.groupBy({ by: ["projectId"], _count: { _all: true } });
  const pCount = new Map(plans.map((p) => [p.projectId, p._count._all]));
  res.json({
    status: "success",
    data: rows.map((p) => ({
      ...projectOut(p),
      buildingsCount: bCount.get(p.id) ?? 0,
      floorsCount: fCount.get(p.id) ?? 0,
      floorPlansCount: pCount.get(p.id) ?? 0,
      units: counts.get(p.name.trim().toLowerCase()) ?? countUnits([]),
    })),
  });
});

projectsRouter.post("/api/admin/projects", manage, async (req: AuthedRequest, res) => {
  const parsed = projectBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = parsed.data;
  const name = canonicalProjectName(b.name).name || b.name;
  const dup = await prisma.project.findFirst({ where: { OR: [{ name: { equals: name, mode: "insensitive" } }, { code: { equals: b.code, mode: "insensitive" } }] } });
  if (dup) return res.status(409).json({ error: dup.code.toLowerCase() === b.code.toLowerCase() ? `Project code "${dup.code}" already exists` : `Project "${dup.name}" already exists` });
  try {
    const key = b.code.toUpperCase();
    const logoUrl = (await storeAsset("project-logos", key, b.logo)) ?? "";
    const logoThumbUrl = (await storeAsset("project-logos", `${key}_thumb`, b.logoThumb)) ?? "";
    const count = await prisma.project.count();
    const p = await prisma.project.create({
      data: {
        name, code: b.code.toUpperCase(), type: b.type, developer: b.developer, location: b.location, address: b.address, description: b.description, status: b.status,
        logoUrl, logoThumbUrl, settings: normalizeSettings(b.settings) as unknown as Prisma.InputJsonValue, sortOrder: b.sortOrder ?? count, createdBy: who(req),
      },
    });
    res.status(201).json({ status: "success", data: projectOut(p) });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/**
 * GET /api/admin/projects/:id/check — ตรวจความครบถ้วนของข้อมูลโครงการ
 *
 * อ่านอย่างเดียว ไม่เขียนอะไร · ตรรกะอยู่ที่ lib/projectCheck ที่เดียว
 * สคริปต์ check-loveit.mjs ก็เรียกปลายทางนี้ จะได้ไม่มีสองชุดที่ค่อยๆ ต่างกันเอง
 */
projectsRouter.get("/api/admin/projects/:id/check", view, async (req, res) => {
  const p = await prisma.project.findUnique({
    where: { id: String(req.params.id) },
    include: { roomTypes: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
  });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const rooms = await prisma.room.findMany({
    where: roomsOf(p.name),
    select: { room: true, building: true, floor: true, type: true, status: true, sizeValue: true },
  });
  const result = checkProject(
    rooms.map((r) => ({ Room: r.room, Building: r.building, Floor: r.floor, Type: r.type, Status: r.status, SizeValue: r.sizeValue })),
    p.roomTypes.map((t) => ({ name: t.name, sqm: t.sqm, bedrooms: t.bedrooms, bathrooms: t.bathrooms, standardPrice: t.standardPrice, imageUrl: t.imageUrl })),
    planReferenceFor(p.name),
    langOf(req),
  );
  res.json({ status: "success", data: { project: p.name, ...result } });
});

projectsRouter.get("/api/admin/projects/:id", view, async (req, res) => {
  const p = await prisma.project.findUnique({
    where: { id: String(req.params.id) },
    include: { buildings: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { floors: { orderBy: [{ sortOrder: "asc" }, { number: "asc" }] } } }, roomTypes: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
  });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const [rooms, plans] = await Promise.all([
    // ดึงขนาด/ราคามาด้วย เพื่อให้หน้า Room Types อ้างอิงค่าจากห้องจริง (ข้อมูลชุดเดียวกับหน้า Matrix)
    prisma.room.findMany({ where: roomsOf(p.name), select: { building: true, floor: true, status: true, note: true, type: true, sizeValue: true, price: true, priceTC: true, priceFQ: true, priceTQ: true } }),
    prisma.floorPlan.findMany({ where: { projectId: p.id }, orderBy: { version: "desc" }, select: { id: true, buildingId: true, floorId: true, version: true, fileUrl: true, mime: true, width: true, height: true, shapes: true, updatedAt: true } }),
  ]);
  const latestByFloor = new Map<string, (typeof plans)[number]>();
  for (const pl of plans) if (pl.floorId && !latestByFloor.has(pl.floorId)) latestByFloor.set(pl.floorId, pl);
  const typeUsage = summarizeTypeUsage(rooms, p.roomTypes.map((t) => t.name));
  const perFloor = new Map<string, typeof rooms>();
  for (const r of rooms) {
    const k = `${r.building.trim().toLowerCase()}::${r.floor.trim()}`;
    if (!perFloor.has(k)) perFloor.set(k, []);
    perFloor.get(k)!.push(r);
  }
  res.json({
    status: "success",
    data: {
      ...projectOut(p),
      units: countUnits(rooms),
      buildings: p.buildings.map((b) => ({
        id: b.id, name: b.name, code: b.code, type: b.type, floorsCount: b.floorsCount, unitsPerFloor: b.unitsPerFloor, imageUrl: b.imageUrl, planUrl: b.planUrl, status: b.status, sortOrder: b.sortOrder,
        units: countUnits(rooms.filter((r) => r.building.trim().toLowerCase() === b.name.trim().toLowerCase() || (!r.building.trim() && b.name === "MAIN"))),
        floors: b.floors.map((f) => {
          const plan = latestByFloor.get(f.id);
          const list = perFloor.get(`${b.name.trim().toLowerCase()}::${f.label}`) ?? (b.name === "MAIN" ? perFloor.get(`::${f.label}`) ?? [] : []);
          return { id: f.id, number: f.number, label: f.label, prefix: f.prefix, layoutUrl: f.layoutUrl, unitsCount: f.unitsCount, sortOrder: f.sortOrder, units: countUnits(list), plan: plan ? { id: plan.id, version: plan.version, fileUrl: plan.fileUrl, mime: plan.mime, width: plan.width, height: plan.height, shapesCount: Array.isArray(plan.shapes) ? (plan.shapes as unknown[]).length : 0, updatedAt: plan.updatedAt.toISOString() } : null };
        }),
      })),
      // ตาราง ตึก × ชั้น × แบบห้อง — คิดจากห้องจริง ไม่ใช่จากแม่แบบ
      typeMatrix: summarizeTypeByFloor(rooms),
      // แบบห้อง (RoomType) กับประเภทที่ห้องจริงใช้ (Room.type) เป็นสองชุดที่ไม่มีอะไรเชื่อมกันอัตโนมัติ
      // จึงบอกมาด้วยว่าแต่ละแบบมีห้องใช้อยู่จริงกี่ห้อง และประเภทไหนที่ห้องใช้แต่ยังไม่มีแม่แบบเลย
      roomTypes: p.roomTypes.map((t) => {
        const u = typeUsage.usage.get(t.name.trim().toLowerCase());
        return {
          id: t.id, name: t.name, sqm: t.sqm, bedrooms: t.bedrooms, bathrooms: t.bathrooms, standardPrice: t.standardPrice,
          imageUrl: t.imageUrl, description: t.description, combinesTypes: t.combinesTypes, sortOrder: t.sortOrder,
          units: u?.units ?? 0, available: u?.available ?? 0, buildings: u?.buildings ?? [],
          // ขนาด/ราคาที่ห้องจริงใช้อยู่ — แม่แบบเก็บราคาเดียว ส่วนห้องจริงมีราคาแยกตามโควตา (TC/FQ/TQ)
          actual: u?.actual ?? null,
        };
      }),
      typesWithoutTemplate: typeUsage.untemplated,
    },
  });
});

projectsRouter.patch("/api/admin/projects/:id", manage, async (req: AuthedRequest, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const parsed = projectBody.partial().extend({ sitePlan: asset, sitePlanShapes: z.unknown().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = onlySent(parsed.data, req.body);
  const data: Prisma.ProjectUpdateInput = {};
  const newName = b.name !== undefined ? canonicalProjectName(b.name).name || b.name : undefined;
  if (newName !== undefined && newName !== p.name) {
    const dup = await prisma.project.findFirst({ where: { id: { not: p.id }, name: { equals: newName, mode: "insensitive" } } });
    if (dup) return res.status(409).json({ error: `Project "${dup.name}" already exists` });
    data.name = newName;
  }
  if (b.code !== undefined && b.code.toUpperCase() !== p.code) {
    const dup = await prisma.project.findFirst({ where: { id: { not: p.id }, code: { equals: b.code, mode: "insensitive" } } });
    if (dup) return res.status(409).json({ error: `Project code "${dup.code}" already exists` });
    data.code = b.code.toUpperCase();
  }
  for (const k of ["type", "developer", "location", "address", "description", "status", "sortOrder"] as const) if (b[k] !== undefined) (data as Record<string, unknown>)[k] = b[k];
  if (b.settings !== undefined) data.settings = normalizeSettings({ ...normalizeSettings(p.settings), ...b.settings }) as unknown as Prisma.InputJsonValue;
  try {
    const key = (data.code as string | undefined) ?? p.code;
    const logo = await storeAsset("project-logos", key, b.logo);
    if (logo !== undefined) data.logoUrl = logo;
    const thumb = await storeAsset("project-logos", `${key}_thumb`, b.logoThumb);
    if (thumb !== undefined) data.logoThumbUrl = thumb;
    const site = await storeAsset("site-plans", key, b.sitePlan);
    if (site !== undefined) data.sitePlanUrl = site;
  } catch (e) {
    return res.status(400).json({ error: (e as Error).message });
  }
  if (b.sitePlanShapes !== undefined) {
    // พื้นที่ตึกบนแปลนโครงการ: [{ buildingId, label, type, points }]
    const raw = Array.isArray(b.sitePlanShapes) ? b.sitePlanShapes : [];
    const shapes = sanitizeShapes(raw.map((s) => ({ ...(s as Record<string, unknown>), room: String((s as Record<string, unknown>).buildingId ?? (s as Record<string, unknown>).label ?? "") })));
    data.sitePlanShapes = shapes.map((s) => {
      const src = raw.find((r) => String((r as Record<string, unknown>).id ?? "") === s.id) as Record<string, unknown> | undefined;
      return { id: s.id, buildingId: String(src?.buildingId ?? ""), label: String(src?.label ?? s.room).slice(0, 60), type: s.type, points: s.points };
    }) as unknown as Prisma.InputJsonValue;
  }
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.project.update({ where: { id: p.id }, data });
    // เปลี่ยนชื่อโครงการ → ย้ายห้องทั้งหมดไปชื่อใหม่ด้วย (ห้องผูกกับชื่อ)
    if (data.name && data.name !== p.name) {
      await tx.room.updateMany({ where: roomsOf(p.name), data: { project: String(data.name), updatedBy: who(req) } });
      await tx.bookingLog.updateMany({ where: { project: { equals: p.name, mode: "insensitive" } }, data: { project: String(data.name) } });
      await tx.roomAudit.updateMany({ where: { project: { equals: p.name, mode: "insensitive" } }, data: { project: String(data.name) } });
    }
    return row;
  });
  res.json({ status: "success", data: projectOut(updated) });
});

/** ลบโครงการ (ต้องพิมพ์ชื่อโครงการยืนยัน) — ลบห้องด้วยเมื่อ deleteRooms = true */
projectsRouter.delete("/api/admin/projects/:id", manage, async (req: AuthedRequest, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const confirm = String(req.body?.confirm ?? "").trim();
  if (confirm.toLowerCase() !== p.name.toLowerCase() && confirm.toLowerCase() !== p.code.toLowerCase()) return res.status(400).json({ error: `Type the project name "${p.name}" to confirm` });
  const deleteRooms = req.body?.deleteRooms === true;
  const roomCount = await prisma.room.count({ where: roomsOf(p.name) });
  if (roomCount > 0 && !deleteRooms) return res.status(409).json({ error: `Project still has ${roomCount} units. Delete the units first or pass deleteRooms=true.`, rooms: roomCount });
  const result = await prisma.$transaction(async (tx) => {
    const removed = deleteRooms ? (await tx.room.deleteMany({ where: roomsOf(p.name) })).count : 0;
    await tx.project.delete({ where: { id: p.id } });
    return removed;
  });
  res.json({ status: "success", deletedRooms: result });
});

// ---------- อาคาร ----------

projectsRouter.post("/api/admin/projects/:id/buildings", manage, async (req: AuthedRequest, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const parsed = buildingBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = parsed.data;
  const dup = await prisma.building.findFirst({ where: { projectId: p.id, name: { equals: b.name, mode: "insensitive" } } });
  if (dup) return res.status(409).json({ error: `Building "${dup.name}" already exists in this project` });
  try {
    const key = `${p.code}_${b.code || b.name}`;
    const imageUrl = (await storeAsset("building-images", key, b.image)) ?? "";
    const planUrl = (await storeAsset("building-plans", key, b.plan)) ?? "";
    const count = await prisma.building.count({ where: { projectId: p.id } });
    const row = await prisma.building.create({ data: { projectId: p.id, name: b.name, code: b.code, type: b.type, floorsCount: b.floorsCount, unitsPerFloor: b.unitsPerFloor, status: b.status, imageUrl, planUrl, sortOrder: b.sortOrder ?? count } });
    let floors = 0;
    if (b.createFloors && b.floorsCount > 0) {
      await prisma.floor.createMany({ data: Array.from({ length: b.floorsCount }, (_, i) => ({ buildingId: row.id, number: i + 1, label: floorLabel(i + 1), prefix: defaultFloorPrefix(i + 1), unitsCount: b.unitsPerFloor, sortOrder: i })) });
      floors = b.floorsCount;
    }
    res.status(201).json({ status: "success", data: row, floorsCreated: floors });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

projectsRouter.patch("/api/admin/buildings/:id", manage, async (req: AuthedRequest, res) => {
  const b0 = await prisma.building.findUnique({ where: { id: String(req.params.id) }, include: { project: true } });
  if (!b0) return res.status(404).json({ error: "Building not found" });
  const parsed = buildingBody.partial().safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = onlySent(parsed.data, req.body);
  const data: Prisma.BuildingUpdateInput = {};
  if (b.name !== undefined && b.name !== b0.name) {
    const dup = await prisma.building.findFirst({ where: { projectId: b0.projectId, id: { not: b0.id }, name: { equals: b.name, mode: "insensitive" } } });
    if (dup) return res.status(409).json({ error: `Building "${dup.name}" already exists` });
    data.name = b.name;
  }
  for (const k of ["code", "type", "floorsCount", "unitsPerFloor", "status", "sortOrder"] as const) if (b[k] !== undefined) (data as Record<string, unknown>)[k] = b[k];
  try {
    const key = `${b0.project.code}_${b.code || b0.code || b0.name}`;
    const image = await storeAsset("building-images", key, b.image);
    if (image !== undefined) data.imageUrl = image;
    const plan = await storeAsset("building-plans", key, b.plan);
    if (plan !== undefined) data.planUrl = plan;
  } catch (e) {
    return res.status(400).json({ error: (e as Error).message });
  }
  const row = await prisma.$transaction(async (tx) => {
    const r = await tx.building.update({ where: { id: b0.id }, data });
    if (data.name && data.name !== b0.name) {
      await tx.room.updateMany({ where: { ...roomsOf(b0.project.name), building: { equals: b0.name, mode: "insensitive" } }, data: { building: String(data.name), updatedBy: who(req) } });
    }
    return r;
  });
  res.json({ status: "success", data: row });
});

projectsRouter.delete("/api/admin/buildings/:id", manage, async (req, res) => {
  const b = await prisma.building.findUnique({ where: { id: String(req.params.id) }, include: { project: true } });
  if (!b) return res.status(404).json({ error: "Building not found" });
  const rooms = await prisma.room.count({ where: { ...roomsOf(b.project.name), building: { equals: b.name, mode: "insensitive" } } });
  if (rooms > 0 && req.body?.deleteRooms !== true) return res.status(409).json({ error: `Building still has ${rooms} units. Pass deleteRooms=true to delete them too.`, rooms });
  const deleted = await prisma.$transaction(async (tx) => {
    const removed = rooms > 0 ? (await tx.room.deleteMany({ where: { ...roomsOf(b.project.name), building: { equals: b.name, mode: "insensitive" } } })).count : 0;
    await tx.building.delete({ where: { id: b.id } });
    return removed;
  });
  res.json({ status: "success", deletedRooms: deleted });
});

// ---------- ชั้น ----------

/** เพิ่มชั้นเดียว {number,...} หรือหลายชั้น {from,to,unitsCount} */
projectsRouter.post("/api/admin/buildings/:id/floors", manage, async (req, res) => {
  const b = await prisma.building.findUnique({ where: { id: String(req.params.id) } });
  if (!b) return res.status(404).json({ error: "Building not found" });
  const existing = new Set((await prisma.floor.findMany({ where: { buildingId: b.id }, select: { label: true } })).map((f) => f.label));
  const bulk = floorsBulkBody.safeParse(req.body ?? {});
  if (bulk.success && req.body?.number === undefined) {
    const { from, to, unitsCount } = bulk.data;
    if (to < from || to - from > 300) return res.status(400).json({ error: "Invalid floor range" });
    const data = [];
    let order = existing.size;
    for (let n = from; n <= to; n++) {
      const label = floorLabel(n);
      if (existing.has(label)) continue;
      data.push({ buildingId: b.id, number: n, label, prefix: defaultFloorPrefix(n), unitsCount, sortOrder: order++ });
    }
    if (data.length) await prisma.floor.createMany({ data });
    await prisma.building.update({ where: { id: b.id }, data: { floorsCount: existing.size + data.length } });
    return res.status(201).json({ status: "success", created: data.length, skipped: to - from + 1 - data.length });
  }
  const parsed = floorBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const f = parsed.data;
  const label = f.label || floorLabel(f.number);
  if (existing.has(label)) return res.status(409).json({ error: `Floor "${label}" already exists` });
  const row = await prisma.floor.create({ data: { buildingId: b.id, number: f.number, label, prefix: f.prefix ?? defaultFloorPrefix(f.number), unitsCount: f.unitsCount, sortOrder: f.sortOrder ?? existing.size } });
  await prisma.building.update({ where: { id: b.id }, data: { floorsCount: existing.size + 1 } });
  res.status(201).json({ status: "success", data: row });
});

projectsRouter.patch("/api/admin/floors/:id", manage, async (req: AuthedRequest, res) => {
  const f0 = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!f0) return res.status(404).json({ error: "Floor not found" });
  const parsed = floorBody.partial().safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const f = onlySent(parsed.data, req.body);
  if (f.label !== undefined && f.label !== f0.label) {
    const dup = await prisma.floor.findFirst({ where: { buildingId: f0.buildingId, id: { not: f0.id }, label: f.label } });
    if (dup) return res.status(409).json({ error: `Floor "${f.label}" already exists` });
  }
  const row = await prisma.$transaction(async (tx) => {
    const r = await tx.floor.update({ where: { id: f0.id }, data: { ...(f.number !== undefined ? { number: f.number } : {}), ...(f.label !== undefined ? { label: f.label } : {}), ...(f.prefix !== undefined ? { prefix: f.prefix } : {}), ...(f.unitsCount !== undefined ? { unitsCount: f.unitsCount } : {}), ...(f.sortOrder !== undefined ? { sortOrder: f.sortOrder } : {}) } });
    if (f.label !== undefined && f.label !== f0.label) {
      await tx.room.updateMany({ where: { ...roomsOf(f0.building.project.name), building: { equals: f0.building.name, mode: "insensitive" }, floor: f0.label }, data: { floor: f.label, updatedBy: who(req) } });
    }
    return r;
  });
  res.json({ status: "success", data: row });
});

projectsRouter.delete("/api/admin/floors/:id", manage, async (req, res) => {
  const f = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!f) return res.status(404).json({ error: "Floor not found" });
  const where = { ...roomsOf(f.building.project.name), building: { equals: f.building.name, mode: "insensitive" as const }, floor: f.label };
  const rooms = await prisma.room.count({ where });
  if (rooms > 0 && req.body?.deleteRooms !== true) return res.status(409).json({ error: `Floor still has ${rooms} units. Pass deleteRooms=true to delete them too.`, rooms });
  const deleted = await prisma.$transaction(async (tx) => {
    const removed = rooms > 0 ? (await tx.room.deleteMany({ where })).count : 0;
    await tx.floor.delete({ where: { id: f.id } });
    await tx.building.update({ where: { id: f.buildingId }, data: { floorsCount: { decrement: 1 } } });
    return removed;
  });
  res.json({ status: "success", deletedRooms: deleted });
});

/**
 * สร้างห้องของชั้นอัตโนมัติ (หรือจากรายการเลขห้องที่ระบุ) — ข้ามห้องที่มีอยู่แล้ว
 * body: { prefix?, units?, start?, pad?, separator?, codes?, roomTypeId?, quota?, dryRun? }
 */
projectsRouter.post("/api/admin/floors/:id/units", manage, async (req: AuthedRequest, res) => {
  const f = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!f) return res.status(404).json({ error: "Floor not found" });
  const parsed = unitsBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const u = parsed.data;
  const codes = (u.codes && u.codes.length ? u.codes : generateUnitCodes({ prefix: u.prefix ?? f.prefix, units: u.units ?? f.unitsCount, start: u.start, pad: u.pad, separator: u.separator }))
    .map((c) => c.trim().toUpperCase()).filter(Boolean);
  const unique = [...new Set(codes)];
  const project = f.building.project;
  const existing = new Set((await prisma.room.findMany({ where: { ...roomsOf(project.name), room: { in: unique } }, select: { room: true } })).map((r) => r.room.toUpperCase()));
  const toCreate = unique.filter((c) => !existing.has(c));
  const roomType = u.roomTypeId ? await prisma.roomType.findFirst({ where: { id: u.roomTypeId, projectId: project.id } }) : null;
  if (u.roomTypeId && !roomType) return res.status(404).json({ error: "Room type not found" });

  // เตือนเมื่อรหัสที่จะสร้างหน้าตาไม่เหมือนห้องที่ชั้นนี้มีอยู่แล้ว (มักเป็นเพราะ prefix ของชั้นผิด)
  const onFloor = (await prisma.room.findMany({
    where: { ...roomsOf(project.name), building: { equals: buildingNameOf(f.building.name), mode: "insensitive" }, floor: f.label },
    select: { room: true },
  })).map((r) => r.room);
  const warning = unitCodeShapeWarning(onFloor, toCreate);

  if (u.dryRun) return res.json({ status: "success", dryRun: true, codes: unique, create: toCreate, skipped: unique.length - toCreate.length, warning });
  const lastOrder = await prisma.room.aggregate({ where: roomsOf(project.name), _max: { sortOrder: true } });
  let order = (lastOrder._max.sortOrder ?? 0) + 1;
  const buildingName = buildingNameOf(f.building.name);
  await prisma.room.createMany({
    data: toCreate.map((room) => ({
      project: project.name, building: buildingName, floor: f.label, room, status: "Available", quota: u.quota ?? "", sortOrder: order++, updatedBy: who(req),
      ...(roomType ? { type: roomType.name, size: roomType.sqm ? String(roomType.sqm) : "", sizeValue: roomType.sqm, price: roomType.standardPrice, priceTC: roomType.standardPrice, priceFQ: roomType.standardPrice, priceTQ: roomType.standardPrice, imageUrl: roomType.imageUrl } : {}),
    })),
    skipDuplicates: true,
  });
  await prisma.floor.update({ where: { id: f.id }, data: { unitsCount: Math.max(f.unitsCount, unique.length), ...(u.prefix !== undefined ? { prefix: u.prefix } : {}) } });
  res.status(201).json({ status: "success", created: toCreate.length, skipped: unique.length - toCreate.length, codes: toCreate, warning });
});

// ---------- แปลนชั้น / แปลนตึก ----------

projectsRouter.get("/api/admin/floor-plans/:id", view, async (req, res) => {
  const p = await prisma.floorPlan.findUnique({ where: { id: String(req.params.id) }, include: { project: true, building: true, floor: true } });
  if (!p) return res.status(404).json({ error: "Floor plan not found" });
  const rooms = p.floor && p.building
    ? await prisma.room.findMany({ where: { ...roomsOf(p.project.name), building: p.building.name === "MAIN" ? undefined : { equals: p.building.name, mode: "insensitive" }, floor: p.floor.label }, orderBy: [{ sortOrder: "asc" }, { room: "asc" }], select: { room: true, status: true, note: true, type: true, size: true, price: true, priceTC: true, priceFQ: true, priceTQ: true, quota: true } })
    : [];
  const versions = p.floorId ? await prisma.floorPlan.findMany({ where: { floorId: p.floorId }, orderBy: { version: "desc" }, select: { id: true, version: true, createdAt: true, createdBy: true } }) : [];
  res.json({
    status: "success",
    data: {
      id: p.id, projectId: p.projectId, buildingId: p.buildingId, floorId: p.floorId, version: p.version, fileUrl: p.fileUrl, sourceUrl: p.sourceUrl, mime: p.mime, width: p.width, height: p.height, shapes: p.shapes,
      project: { name: p.project.name, code: p.project.code }, building: p.building ? { name: p.building.name } : null, floor: p.floor ? { label: p.floor.label, number: p.floor.number } : null,
      rooms: rooms.map((r) => ({ ...r, unified: unifiedStatus(r) })), versions,
    },
  });
});

/** อัปโหลดแปลนชั้นเวอร์ชันใหม่ (PNG/JPG/WebP; PDF ให้ฝั่ง client แปลงหน้าแรกเป็นรูปแล้วส่ง source มาด้วย — SVG ไม่รับ ดู ASSET_MIMES) */
projectsRouter.post("/api/admin/floors/:id/plan", manage, async (req: AuthedRequest, res) => {
  const f = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!f) return res.status(404).json({ error: "Floor not found" });
  const parsed = planBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = parsed.data;
  const info = inspectDataUri(b.file);
  if (!info && !/^https?:\/\//i.test(b.file)) return res.status(400).json({ error: "Unsupported file: use PNG, JPG, WebP or PDF up to 15 MB" });
  if (info?.mime === "application/pdf") return res.status(400).json({ error: "Send the PDF's first page as an image in `file` and the PDF itself in `source`" });
  const last = await prisma.floorPlan.findFirst({ where: { floorId: f.id }, orderBy: { version: "desc" } });
  const key = `${f.building.project.code}_${f.building.code || f.building.name}_F${f.label}`;
  try {
    const fileUrl = (await storeAsset("floor-plans", key, b.file)) as string;
    const sourceUrl = (await storeAsset("floor-plans", `${key}_src`, b.source)) ?? "";
    const shapes = b.shapes !== undefined ? sanitizeShapes(b.shapes) : ((last?.shapes as unknown as PlanShape[] | undefined) ?? []); // เวอร์ชันใหม่สืบทอดพิกัดเดิม
    const row = await prisma.floorPlan.create({
      data: { projectId: f.building.projectId, buildingId: f.buildingId, floorId: f.id, version: (last?.version ?? 0) + 1, fileUrl, sourceUrl, mime: info?.mime ?? "image/png", width: b.width, height: b.height, shapes: shapes as unknown as Prisma.InputJsonValue, createdBy: who(req) },
    });
    res.status(201).json({ status: "success", data: { id: row.id, version: row.version, fileUrl: row.fileUrl, shapes: row.shapes } });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/**
 * แบบห้องแต่ละไทป์ของชั้นนี้ ("ROOM LAYOUT PLAN") — หัวข้อ Layout Reference ในหน้าจอง
 * body: { file } · ส่ง file เป็นค่าว่างเพื่อล้างกลับไปใช้ของทั้งตึก/ไฟล์ใน public/
 *
 * **คนละอย่างกับผังชั้น** ที่อยู่ในตาราง FloorPlan: ผังชั้นมองทั้งชั้นจากด้านบนและมีพิกัดห้องผูกไว้
 * ส่วนแผ่นนี้คือแบบห้องแต่ละไทป์ ไม่มีพิกัดห้อง จึงเก็บเป็น URL เดียวบนตัวชั้น ไม่ต้องทำเวอร์ชัน
 */
projectsRouter.post("/api/admin/floors/:id/layout", manage, async (req: AuthedRequest, res) => {
  const f = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!f) return res.status(404).json({ error: "Floor not found" });
  const parsed = z.object({ file: z.string().max(20 * 1024 * 1024) }).safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  try {
    const key = `${f.building.project.code}_${f.building.code || f.building.name}_F${f.label}_layout`;
    const layoutUrl = (await storeAsset("floor-layouts", key, parsed.data.file)) ?? "";
    const row = await prisma.floor.update({ where: { id: f.id }, data: { layoutUrl } });
    res.json({ status: "success", data: { id: row.id, layoutUrl: row.layoutUrl } });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/** บันทึกพิกัดห้องบนแปลน */
/**
 * POST /api/admin/floors/:id/plan/copy — คัดลอกแปลนจากชั้นอื่นที่ผังเหมือนกัน
 * body: { fromFloorId }
 *
 * LOVEIT ตึก A ชั้น 3–8 ผังเดียวกันหมด เดิมต้องอัปโหลดรูปเดิมซ้ำ 6 รอบ
 * แล้วลากกรอบผูกเลขห้องใหม่ทุกชั้น ชั้นละ 24 กรอบ
 *
 * ทำเป็น "คัดลอก" ไม่ใช่ "อ้างอิงแบบมีชีวิต" ตั้งใจ เพราะ shapes เก็บ**เลขห้องของชั้นนั้น**
 * ถ้าชั้น 4 อ้างอิงแปลนของชั้น 3 ตรงๆ หน้าเว็บจะโชว์เลขห้องของชั้น 3 บนชั้น 4 ซึ่งผิด
 * คัดลอกแล้วแปลงเลขห้องให้ตรงชั้นปลายทาง จึงได้แปลนของตัวเองที่แก้ต่อได้อิสระ
 */
projectsRouter.post("/api/admin/floors/:id/plan/copy", manage, async (req: AuthedRequest, res) => {
  const target = await prisma.floor.findUnique({ where: { id: String(req.params.id) }, include: { building: { include: { project: true } } } });
  if (!target) return res.status(404).json({ error: "Floor not found" });
  const parsed = z.object({ fromFloorId: str(40).min(1) }).safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  if (parsed.data.fromFloorId === target.id) return res.status(400).json({ error: "Pick a different floor to copy from" });

  const source = await prisma.floor.findUnique({ where: { id: parsed.data.fromFloorId }, include: { building: { include: { project: true } } } });
  if (!source) return res.status(404).json({ error: "Source floor not found" });
  // ข้ามโครงการไม่ได้ — เลขห้องและผังคนละชุดกันคนละโครงการ
  if (source.building.projectId !== target.building.projectId) return res.status(400).json({ error: "Can only copy a plan from a floor in the same project" });

  const sourcePlan = await prisma.floorPlan.findFirst({ where: { floorId: source.id }, orderBy: { version: "desc" } });
  if (!sourcePlan) return res.status(400).json({ error: `Floor ${source.label} has no plan to copy` });

  // เลขห้องของสองชั้น ใช้จับคู่ตามตำแหน่งในรายการที่เรียงแล้ว
  const roomsOfFloor = (projectName: string, buildingName: string, label: string) =>
    prisma.room.findMany({
      where: { project: { equals: projectName, mode: "insensitive" }, building: { equals: buildingName, mode: "insensitive" }, floor: label },
      select: { room: true, type: true },
    });
  const [srcRooms, dstRooms] = await Promise.all([
    roomsOfFloor(source.building.project.name, source.building.name, source.label),
    roomsOfFloor(target.building.project.name, target.building.name, target.label),
  ]);
  // ล็อบบี้ไม่อยู่บนผังขาย จึงไม่เอามาร่วมจับคู่ (เกณฑ์เดียวกับ countUnits)
  const sellable = (list: { room: string; type: string }[]) => list.filter((r) => !isNonSellableUnit(r)).map((r) => r.room);

  const copied = copyPlanShapes(
    (sourcePlan.shapes as unknown as PlanShape[] | undefined) ?? [],
    sellable(srcRooms),
    sellable(dstRooms),
  );

  const last = await prisma.floorPlan.findFirst({ where: { floorId: target.id }, orderBy: { version: "desc" } });
  const row = await prisma.floorPlan.create({
    data: {
      projectId: target.building.projectId,
      buildingId: target.building.id,
      floorId: target.id,
      version: (last?.version ?? 0) + 1,
      fileUrl: sourcePlan.fileUrl,
      sourceUrl: sourcePlan.sourceUrl,
      mime: sourcePlan.mime,
      width: sourcePlan.width,
      height: sourcePlan.height,
      shapes: copied.shapes as unknown as Prisma.InputJsonValue,
      createdBy: who(req),
    },
  });
  res.status(201).json({
    status: "success",
    data: { id: row.id, version: row.version, fileUrl: row.fileUrl, shapes: copied.shapes },
    from: { floorId: source.id, label: source.label, building: source.building.name, version: sourcePlan.version },
    mapped: copied.mapped,
    unmapped: copied.unmapped,
    shapes: copied.shapes.length,
  });
});

projectsRouter.patch("/api/admin/floor-plans/:id", manage, async (req, res) => {
  const p = await prisma.floorPlan.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Floor plan not found" });
  const shapes = sanitizeShapes(req.body?.shapes);
  const size = { ...(Number.isInteger(req.body?.width) ? { width: Number(req.body.width) } : {}), ...(Number.isInteger(req.body?.height) ? { height: Number(req.body.height) } : {}) };
  const row = await prisma.floorPlan.update({ where: { id: p.id }, data: { shapes: shapes as unknown as Prisma.InputJsonValue, ...size } });
  res.json({ status: "success", data: { id: row.id, version: row.version, shapes: row.shapes } });
});

projectsRouter.delete("/api/admin/floor-plans/:id", manage, async (req, res) => {
  const p = await prisma.floorPlan.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Floor plan not found" });
  await prisma.floorPlan.delete({ where: { id: p.id } });
  res.json({ status: "success" });
});

// ---------- แบบห้อง (Room Template) ----------

projectsRouter.post("/api/admin/projects/:id/room-types", manage, async (req, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const parsed = roomTypeBody.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const t = parsed.data;
  const dup = await prisma.roomType.findFirst({ where: { projectId: p.id, name: { equals: t.name, mode: "insensitive" } } });
  if (dup) return res.status(409).json({ error: `Room type "${dup.name}" already exists` });
  const combines = parseCombines(t.combinesTypes);
  if (combines.length) {
    const names = (await prisma.roomType.findMany({ where: { projectId: p.id }, select: { name: true } })).map((r) => r.name);
    const check = checkCombines(combines, names, t.name);
    if (!check.ok) return res.status(400).json({ error: check.error });
  }
  try {
    const imageUrl = (await storeAsset("room-types", `${p.code}_${t.name}`, t.image)) ?? "";
    const count = await prisma.roomType.count({ where: { projectId: p.id } });
    const row = await prisma.roomType.create({ data: { projectId: p.id, name: t.name, sqm: t.sqm, bedrooms: t.bedrooms, bathrooms: t.bathrooms, standardPrice: t.standardPrice, description: t.description, combinesTypes: formatCombines(combines), imageUrl, sortOrder: t.sortOrder ?? count } });
    res.status(201).json({ status: "success", data: row });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

/**
 * สรุปแบบห้องจากห้องจริงของโครงการ (ช่อง Room.type) แล้วสร้างให้ — ข้อมูลชุดเดียวกับที่หน้า Matrix ใช้
 *
 * ไม่ใส่ apply = ดูแผนอย่างเดียว ไม่เขียนอะไรเลย
 * แบบที่มีชื่อนี้อยู่แล้วจะถูกข้าม ไม่ทับของเดิม และ**ไม่แตะห้องสักห้อง**
 * จำนวนห้องน้ำไม่มีในตาราง Room จึงตั้ง 0 ไว้ให้ผู้ดูแลระบบกรอกเอง
 */
projectsRouter.post("/api/admin/projects/:id/room-types/generate", manage, async (req, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const apply = req.body?.apply === true;
  // แยกตามตึก: ชื่อประเภทเดียวกันคนละตึกเป็นคนละแบบ (ชื่อที่สร้างจะมีชื่อตึกนำหน้า)
  const perBuilding = req.body?.perBuilding === true;

  const [rooms, existing] = await Promise.all([
    prisma.room.findMany({ where: roomsOf(p.name), select: { type: true, sizeValue: true, priceTC: true, price: true, building: true } }),
    prisma.roomType.findMany({ where: { projectId: p.id }, select: { name: true } }),
  ]);
  const { types, skipped } = planRoomTypesFromRooms(rooms, existing.map((t) => t.name), { perBuilding });
  const todo = types.filter((t) => !t.exists);
  if (!apply) return res.json({ status: "success", data: { types, skipped, created: 0, applied: false } });

  let created = 0;
  let order = existing.length;
  for (const t of todo) {
    try {
      await prisma.roomType.create({
        data: {
          projectId: p.id, name: t.name, sqm: t.sqm ?? 0, bedrooms: t.bedrooms ?? 0,
          // ตาราง Room ไม่มีข้อมูลห้องน้ำ — ไม่เดาจากจำนวนห้องนอน
          bathrooms: 0, standardPrice: t.standardPrice ?? 0, description: "", imageUrl: "", sortOrder: order++,
        },
      });
      created++;
    } catch (e) {
      // ชื่อซ้ำ (มีคนสร้างคั่นระหว่างทำงาน) ไม่ใช่เหตุให้หยุดทั้งชุด
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  res.status(201).json({ status: "success", data: { types, skipped, created, applied: true } });
});

projectsRouter.patch("/api/admin/room-types/:id", manage, async (req, res) => {
  const t0 = await prisma.roomType.findUnique({ where: { id: String(req.params.id) }, include: { project: true } });
  if (!t0) return res.status(404).json({ error: "Room type not found" });
  const parsed = roomTypeBody.partial().extend({ applyToRooms: z.boolean().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  // zod 4 เติมค่า default ให้ช่องที่ไม่ได้ส่งมาแม้เรียก .partial() แล้ว — ถ้าไม่กรอง
  // แก้ราคาอย่างเดียวจะทำให้ขนาด/ห้องนอน/ห้องน้ำกลายเป็น 0 และคำอธิบายหายไป
  const t = onlySent(parsed.data, req.body);
  const data: Prisma.RoomTypeUpdateInput = {};
  for (const k of ["name", "sqm", "bedrooms", "bathrooms", "standardPrice", "description", "sortOrder"] as const) if (t[k] !== undefined) (data as Record<string, unknown>)[k] = t[k];
  if (t.combinesTypes !== undefined) {
    const combines = parseCombines(t.combinesTypes);
    if (combines.length) {
      const names = (await prisma.roomType.findMany({ where: { projectId: t0.projectId }, select: { name: true } })).map((r) => r.name);
      const check = checkCombines(combines, names, t.name ?? t0.name);
      if (!check.ok) return res.status(400).json({ error: check.error });
    }
    data.combinesTypes = formatCombines(combines);
  }
  try {
    const image = await storeAsset("room-types", `${t0.project.code}_${t.name || t0.name}`, t.image);
    if (image !== undefined) data.imageUrl = image;
  } catch (e) {
    return res.status(400).json({ error: (e as Error).message });
  }
  const row = await prisma.roomType.update({ where: { id: t0.id }, data });

  /**
   * เปลี่ยนชื่อแบบห้อง = เปลี่ยนป้ายเฉยๆ ต้องตามไปเปลี่ยนที่ห้อง **ทุกห้อง** ที่ใช้แบบนี้
   *
   * แม่แบบกับห้องผูกกันด้วยชื่อเท่านั้น ไม่มี id เชื่อม ถ้าไม่ตามไปแก้ ห้องทั้งหมดจะหลุดจากแม่แบบ
   * และโผล่เป็น "ประเภทที่ยังไม่มีแม่แบบ" แทน ของเดิมแก้ให้เฉพาะห้องว่าง (ตอนติ๊ก applyToRooms)
   * ห้องที่ขายแล้วจึงค้างชื่อเก่า กลายเป็นแบบห้องแตกเป็นสองก้อนที่ไม่มีใครรู้
   */
  const renamed = row.name !== t0.name
    ? (await prisma.room.updateMany({
        where: { ...roomsOf(t0.project.name), type: { equals: t0.name, mode: "insensitive" } },
        data: { type: row.name },
      })).count
    : 0;

  /**
   * รูปของแบบห้องต้องไปถึงห้องจริง ไม่งั้นอัปแล้วหน้าจองไม่เปลี่ยน
   *
   * หน้ารายละเอียดห้องเลือกรูปตามลำดับ: รูปที่ตั้งไว้ที่ห้องเอง → รูปที่ฝังไว้ในโค้ด → แปลนตามประเภท
   * มันไม่เคยไปอ่านรูปของแม่แบบเลย อัปรูปที่แบบห้องแล้วห้องจึงยังโชว์รูปเดิมของมัน
   *
   * แก้ให้เฉพาะห้องที่ยัง**ไม่มีรูปของตัวเอง** หรือที่ใช้รูปเก่าของแม่แบบอยู่
   * ห้องที่ผู้ดูแลระบบไปตั้งรูปจริงของห้องนั้นไว้เองจะไม่ถูกทับ และอัปรูปแม่แบบซ้ำรอบสองก็ยังตามไปแก้ได้
   * ไม่จำกัดเฉพาะห้องว่าง เพราะรูปเป็นแค่ภาพประกอบ ไม่ใช่ราคาที่ตกลงกับลูกค้าไว้แล้ว
   */
  let imagesApplied = 0;
  if (row.imageUrl && row.imageUrl !== t0.imageUrl) {
    const r = await prisma.room.updateMany({
      where: {
        ...roomsOf(t0.project.name),
        type: { equals: row.name, mode: "insensitive" },
        OR: [{ imageUrl: "" }, ...(t0.imageUrl ? [{ imageUrl: t0.imageUrl }] : [])],
      },
      data: { imageUrl: row.imageUrl },
    });
    imagesApplied = r.count;
  }

  let applied = 0;
  if (t.applyToRooms) {
    // ปรับ**ค่า** (ขนาด/ราคา/รูป) ให้ตรงกับแม่แบบ — เฉพาะห้องว่างโดยตั้งใจ
    // ห้องที่จอง/ขายแล้วต้องคงราคาที่ตกลงกันไว้ การเปลี่ยนชื่อข้างบนไม่กระทบตรงนี้
    const r = await prisma.room.updateMany({
      where: { ...roomsOf(t0.project.name), type: { equals: row.name, mode: "insensitive" }, status: "Available" },
      data: { size: row.sqm ? String(row.sqm) : "", sizeValue: row.sqm, ...(row.standardPrice ? { price: row.standardPrice, priceTC: row.standardPrice, priceFQ: row.standardPrice, priceTQ: row.standardPrice } : {}), ...(row.imageUrl ? { imageUrl: row.imageUrl } : {}) },
    });
    applied = r.count;
  }
  res.json({ status: "success", data: row, applied, renamed, imagesApplied });
});

projectsRouter.delete("/api/admin/room-types/:id", manage, async (req, res) => {
  const t = await prisma.roomType.findUnique({ where: { id: String(req.params.id) } });
  if (!t) return res.status(404).json({ error: "Room type not found" });
  await prisma.roomType.delete({ where: { id: t.id } });
  res.json({ status: "success" });
});

// ---------- โคลนโครงสร้างโครงการ ----------

/** โคลนโครงการ: อาคาร ชั้น แบบห้อง แปลนชั้น (+พิกัด) และห้อง (สถานะ Available ไม่มีข้อมูลลูกค้า/การจอง) ถ้า copyUnits */
projectsRouter.post("/api/admin/projects/:id/clone", manage, async (req: AuthedRequest, res) => {
  const src = await prisma.project.findUnique({ where: { id: String(req.params.id) }, include: { buildings: { include: { floors: true } }, roomTypes: true, floorPlans: { orderBy: { version: "desc" } } } });
  if (!src) return res.status(404).json({ error: "Project not found" });
  const parsed = z.object({ name: str(120).min(1), code: str(30).min(1).regex(/^[A-Za-z0-9_-]+$/), copyUnits: z.boolean().default(false), copyFloorPlans: z.boolean().default(true), copyRoomTypes: z.boolean().default(true) }).safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error);
  const b = parsed.data;
  const name = canonicalProjectName(b.name).name || b.name;
  const dup = await prisma.project.findFirst({ where: { OR: [{ name: { equals: name, mode: "insensitive" } }, { code: { equals: b.code, mode: "insensitive" } }] } });
  if (dup) return res.status(409).json({ error: `Project "${dup.name}" / code "${dup.code}" already exists` });
  const rooms = b.copyUnits ? await prisma.room.findMany({ where: roomsOf(src.name) }) : [];
  const result = await prisma.$transaction(async (tx) => {
    const count = await tx.project.count();
    const p = await tx.project.create({ data: { name, code: b.code.toUpperCase(), type: src.type, developer: src.developer, location: src.location, address: src.address, description: src.description, logoUrl: src.logoUrl, logoThumbUrl: src.logoThumbUrl, status: "active", settings: src.settings as Prisma.InputJsonValue, sitePlanUrl: src.sitePlanUrl, sitePlanShapes: src.sitePlanShapes as Prisma.InputJsonValue, sortOrder: count, createdBy: who(req) } });
    const floorMap = new Map<string, string>();
    for (const bd of src.buildings) {
      const nb = await tx.building.create({ data: { projectId: p.id, name: bd.name, code: bd.code, type: bd.type, floorsCount: bd.floorsCount, unitsPerFloor: bd.unitsPerFloor, imageUrl: bd.imageUrl, planUrl: bd.planUrl, status: bd.status, sortOrder: bd.sortOrder } });
      for (const fl of bd.floors) {
        const nf = await tx.floor.create({ data: { buildingId: nb.id, number: fl.number, label: fl.label, prefix: fl.prefix, unitsCount: fl.unitsCount, sortOrder: fl.sortOrder } });
        floorMap.set(fl.id, nf.id);
        if (b.copyFloorPlans) {
          const latest = src.floorPlans.find((fp) => fp.floorId === fl.id);
          if (latest) await tx.floorPlan.create({ data: { projectId: p.id, buildingId: nb.id, floorId: nf.id, version: 1, fileUrl: latest.fileUrl, sourceUrl: latest.sourceUrl, mime: latest.mime, width: latest.width, height: latest.height, shapes: latest.shapes as Prisma.InputJsonValue, createdBy: who(req) } });
        }
      }
    }
    if (b.copyRoomTypes) for (const t of src.roomTypes) await tx.roomType.create({ data: { projectId: p.id, name: t.name, sqm: t.sqm, bedrooms: t.bedrooms, bathrooms: t.bathrooms, standardPrice: t.standardPrice, imageUrl: t.imageUrl, description: t.description, sortOrder: t.sortOrder } });
    let units = 0;
    if (rooms.length) {
      // คัดลอกเฉพาะโครงสร้างห้อง — ไม่คัดลอกการจอง ลูกค้า การชำระเงิน สถานะขาย
      await tx.room.createMany({
        data: rooms.map((r) => ({ project: p.name, building: r.building, floor: r.floor, room: r.room, status: "Available", size: r.size, sizeValue: r.sizeValue, view: r.view, price: r.price, priceTC: r.priceTC, priceFQ: r.priceFQ, priceTQ: r.priceTQ, type: r.type, quota: r.quota, direction: r.direction, imageUrl: r.imageUrl, sortOrder: r.sortOrder, updatedBy: who(req) })),
        skipDuplicates: true,
      });
      units = rooms.length;
    }
    return { project: p, units };
  }, { timeout: 120000 });
  res.status(201).json({ status: "success", data: projectOut(result.project), units: result.units });
});

// ---------- แดชบอร์ดโครงการ ----------

projectsRouter.get("/api/admin/projects/:id/dashboard", view, async (req, res) => {
  const p = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return res.status(404).json({ error: "Project not found" });
  const rooms = await prisma.room.findMany({ where: roomsOf(p.name), select: { building: true, floor: true, status: true, note: true, price: true, priceTC: true, priceFQ: true, priceTQ: true, quota: true, type: true, bookingTime: true, lastUpdate: true } });
  const priceOf = (r: (typeof rooms)[number]) => (r.quota === "FQ" ? r.priceFQ : r.quota === "TQ" ? r.priceTQ : r.priceTC) || r.price || 0;
  const counts = countUnits(rooms);
  const sold = rooms.filter((r) => unifiedStatus(r) === "SOLD");
  const priced = rooms.filter((r) => priceOf(r) > 0);
  const salesValue = sold.reduce((s, r) => s + priceOf(r), 0);
  const averagePrice = priced.length ? priced.reduce((s, r) => s + priceOf(r), 0) / priced.length : 0;
  const sellable = counts.total - counts.inactive - counts.blocked - counts.maintenance;
  const occupancy = sellable > 0 ? (counts.sold + counts.booked + counts.reserved) / sellable : 0;
  // ยอดขายรายเดือน 12 เดือนล่าสุด จาก BookingLog (→ Booked)
  const since = new Date(); since.setMonth(since.getMonth() - 11); since.setDate(1); since.setHours(0, 0, 0, 0);
  const logs = await prisma.bookingLog.findMany({ where: { project: { equals: p.name, mode: "insensitive" }, toStatus: "Booked", createdAt: { gte: since } }, select: { createdAt: true, roomRef: { select: { price: true, priceTC: true, priceFQ: true, priceTQ: true, quota: true } } } });
  const months: { month: string; units: number; value: number }[] = [];
  for (let i = 0; i < 12; i++) { const d = new Date(since); d.setMonth(since.getMonth() + i); months.push({ month: d.toISOString().slice(0, 7), units: 0, value: 0 }); }
  for (const l of logs) {
    const m = months.find((x) => x.month === l.createdAt.toISOString().slice(0, 7));
    if (m) { m.units++; m.value += priceOf({ ...l.roomRef, building: "", floor: "", status: "Booked", note: "", type: "", bookingTime: null, lastUpdate: l.createdAt }); }
  }
  const group = <K extends string>(key: (r: (typeof rooms)[number]) => K) => {
    const map = new Map<string, { name: string; total: number; sold: number; available: number; value: number }>();
    for (const r of rooms) {
      const k = key(r) || "-";
      if (!map.has(k)) map.set(k, { name: k, total: 0, sold: 0, available: 0, value: 0 });
      const g = map.get(k)!;
      g.total++;
      const u = unifiedStatus(r);
      if (u === "SOLD") { g.sold++; g.value += priceOf(r); }
      if (u === "AVAILABLE") g.available++;
    }
    return [...map.values()];
  };
  const byBuilding = group((r) => r.building.trim() || "MAIN").sort((a, b) => a.name.localeCompare(b.name));
  const byFloor = group((r) => r.floor.trim()).sort((a, b) => (parseInt(a.name) || 0) - (parseInt(b.name) || 0));
  const byType = group((r) => r.type.trim()).sort((a, b) => b.total - a.total);
  const ranges = [0, 2e6, 3e6, 4e6, 5e6, 7e6, 10e6, Infinity];
  const priceRange = ranges.slice(0, -1).map((lo, i) => {
    const hi = ranges[i + 1];
    const list = priced.filter((r) => priceOf(r) >= lo && priceOf(r) < hi);
    return { name: hi === Infinity ? `≥ ${lo / 1e6}M` : `${lo / 1e6}–${hi / 1e6}M`, total: list.length, sold: list.filter((r) => unifiedStatus(r) === "SOLD").length };
  }).filter((x) => x.total > 0);
  res.json({
    status: "success",
    data: {
      project: projectOut(p), units: counts, salesValue, averagePrice, occupancy, inventoryValue: rooms.filter((r) => unifiedStatus(r) === "AVAILABLE").reduce((s, r) => s + priceOf(r), 0),
      salesByMonth: months, unitsByStatus: [
        { name: "Available", value: counts.available }, { name: "Holding", value: counts.holding }, { name: "Reserved", value: counts.reserved },
        { name: "Booked", value: counts.booked }, { name: "Sold", value: counts.sold }, { name: "Inactive", value: counts.inactive + counts.blocked + counts.maintenance },
      ].filter((x) => x.value > 0),
      salesByBuilding: byBuilding, salesByFloor: byFloor, priceRange, roomTypePerformance: byType,
    },
  });
});

// ---------- Import ห้อง (ตรวจก่อนนำเข้า) ----------

/**
 * ตรวจไฟล์ Excel ก่อน import: valid / duplicate (ซ้ำในไฟล์ หรือมีอยู่แล้วในระบบ) / invalid (ไม่มีเลขห้อง/โครงการ, ราคา/ขนาดไม่ใช่ตัวเลข, สถานะไม่รู้จัก)
 * body: { rows: [...], project?: ชื่อโครงการ (ใช้เมื่อไฟล์ไม่มีคอลัมน์ Project) }
 */
projectsRouter.post("/api/admin/projects/import-preview", manage, async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Record<string, unknown>[]) : null;
  if (!rows) return res.status(400).json({ error: "rows must be an array" });
  const defaultProject = String(req.body?.project ?? "").trim();
  const existingProjects = await prisma.room.groupBy({ by: ["project"] });
  const spelling = new Map(existingProjects.map((p) => [p.project.trim().toLowerCase(), p.project]));
  const buildingRows = (await prisma.building.findMany({ select: { name: true, code: true, project: { select: { name: true } } } })).map((b) => ({ projectName: b.project.name, name: b.name, code: b.code }));
  const resolveBuilding = buildingResolver(buildingRows);
  const seen = new Map<string, number>();
  const prepared = rows.slice(0, 20000).map((raw, i) => {
    const row = { ...raw };
    if (defaultProject && !String(row.Project ?? row.project ?? "").trim()) row.Project = defaultProject;
    const lower: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) lower[k.trim().toLowerCase()] = v;
    const get = (...keys: string[]) => { for (const k of keys) { const v = lower[k]; if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim(); } return ""; };
    const n = normalizeImportRow(row);
    const problems: string[] = [];
    if (!n.room) problems.push("Unit ID is missing");
    if (!n.project) problems.push("Project is missing");
    for (const [label, val] of [["Price", get("price", "price tc", "pricetc")], ["SQM", get("sqm", "size", "area")]] as const) if (val && !/^[\d,.\s]+(sqm|sq\.?m\.?|thb|฿)?$/i.test(val)) problems.push(`${label} is not a number: ${val}`);
    const statusRaw = get("status");
    if (statusRaw && normalizeStatus(statusRaw) === "Available" && !/^(available|ว่าง)$/i.test(statusRaw) && !bookingStatusFromUnified(statusRaw)) problems.push(`Unknown status: ${statusRaw}`);
    const project = spelling.get(n.project.trim().toLowerCase()) ?? n.project;
    return { line: i + 1, project, building: resolveBuilding(project, n.building), floor: n.floor, room: n.room, type: n.type, size: n.size, price: n.priceTC || n.price, quota: n.quota, status: n.status, problems };
  });
  // เลขห้องซ้ำข้ามตึก → แสดงรหัสที่จะถูกบันทึกจริง (เติมรหัสตึกนำหน้า) เหมือนตอนนำเข้า
  const dis = disambiguateRoomCodes(prepared, buildingRows);
  const renamedFrom = new Map(dis.renamed.map((r) => [`${r.project}::${r.building}::${r.to}`, r.from]));
  const items = dis.rows.map((x) => {
    const key = `${x.project.toLowerCase()}::${x.room}`;
    const dupOfRow = x.room ? seen.get(key) : undefined;
    if (x.room) seen.set(key, x.line);
    const from = renamedFrom.get(`${x.project}::${x.building}::${x.room}`);
    return { ...x, dupOfRow, renamedFrom: from ?? "" };
  });
  const keys = items.filter((x) => x.room && x.project).map((x) => ({ project: x.project, room: x.room }));
  const existing = keys.length ? await prisma.room.findMany({ where: { OR: keys.slice(0, 5000).map((k) => ({ project: { equals: k.project, mode: "insensitive" as const }, room: k.room })) }, select: { project: true, room: true } }) : [];
  const existSet = new Set(existing.map((r) => `${r.project.toLowerCase()}::${r.room.toUpperCase()}`));
  const classified = items.map((x) => {
    const status = x.problems.length ? "invalid" : x.dupOfRow ? "duplicate" : existSet.has(`${x.project.toLowerCase()}::${x.room}`) ? "existing" : "valid";
    const renamedNote = x.renamedFrom ? `Stored as ${x.room} (unit ${x.renamedFrom} repeats in other buildings)` : "";
    return { ...x, result: status, note: [status === "duplicate" ? `Duplicate of row ${x.dupOfRow}` : status === "existing" ? "Already in system (will be updated)" : x.problems.join("; "), renamedNote].filter(Boolean).join(" · ") };
  });
  const summary = { total: classified.length, valid: 0, existing: 0, duplicate: 0, invalid: 0 };
  for (const c of classified) summary[c.result as keyof typeof summary]++;
  res.json({ status: "success", summary, prefixed: dis.renamed.length, prefixes: dis.prefixes, rows: classified.slice(0, 2000), projects: [...new Set(classified.map((c) => c.project).filter(Boolean))] });
});

/** ซิงก์โครงการ/ตึก/ชั้นจากข้อมูลห้อง (เรียกซ้ำได้) */
projectsRouter.post("/api/admin/projects/sync-from-rooms", manage, async (req: AuthedRequest, res) => {
  res.json({ status: "success", ...(await syncProjectsFromRooms(who(req))) });
});
