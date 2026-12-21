import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db";
import { actorOf, recordAudit } from "../lib/auditLog";
import { requireFunction, type AuthedRequest } from "../auth";
const requireAdmin = requireFunction("admin.integrations"); // ผู้ที่มีฟังก์ชัน Integrations (Admin ผ่านเสมอ)
import { DEFAULT_SCOPES, INTEGRATION_SCOPES, generateKey, normalizeScopes, requireApiKey, type IntegrationRequest } from "../lib/integrationAuth";
import { countUnits, unifiedStatus } from "../lib/projects";
import { buildBookingEvent } from "../lib/webhooks";
import { canonicalProjectName } from "../lib/rooms";
import { agencyUserOut } from "../lib/agencyUsers";
import { PROJECTS_LIST } from "./agency";

/**
 * Integration API v1 — ให้ระบบภายนอก (Agency Care, Deal D, CollectPro) ดึงข้อมูลจาก Booking ด้วย API key
 *   ฝั่ง Booking เท่านั้น ไม่ต้องแก้อะไรในระบบปลายทาง: ปลายทางเรียก GET มาที่ /api/integration/v1/* พร้อม
 *   Authorization: Bearer bk_live_…  (สร้างคีย์ที่ Menu → Integrations)
 *   ทุก endpoint อ่านอย่างเดียว, แบ่งหน้า, กรองด้วย updatedSince / since เพื่อดึงเฉพาะที่เปลี่ยน
 * เอกสาร: docs/integration-api.md
 */
export const integrationRouter = Router();
const API_VERSION = "v1";
const SOURCE = "booking.chaithanin.com";

const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(500).default(100) });
const dateOrNull = (v: unknown) => { const s = String(v ?? "").trim(); if (!s) return null; const d = new Date(s); return isNaN(d.getTime()) ? null : d; };
const projectWhere = (name: string): Prisma.RoomWhereInput => (name ? { project: { equals: canonicalProjectName(name).name || name, mode: "insensitive" } } : {});

const unitOut = (r: Prisma.RoomGetPayload<Record<string, never>>, pii: boolean) => ({
  project: r.project, building: r.building, floor: r.floor, unit: r.room,
  status: r.status, statusCode: unifiedStatus(r),
  type: r.type, size: r.sizeValue || Number(r.size) || 0, view: r.view, direction: r.direction,
  price: { tc: r.priceTC || r.price, fq: r.priceFQ || r.price, tq: r.priceTQ || r.price },
  quota: r.quota, agency: r.agency, sale: r.sale, bookingRef: r.bookingId, bookingTime: r.bookingTime?.toISOString() ?? null,
  ...(pii ? { customer: r.customer, mobile: r.mobile, payment: r.payment } : {}),
  note: r.note, updatedAt: r.lastUpdate.toISOString(), version: r.version,
});

integrationRouter.get("/api/integration/v1/health", (_req, res) => res.json({ ok: true, version: API_VERSION, source: SOURCE, time: new Date().toISOString() }));

/** ตัวตนของคีย์ที่ใช้อยู่ + scope */
integrationRouter.get("/api/integration/v1/me", requireApiKey("read:projects"), (req: IntegrationRequest, res) => res.json({ ok: true, key: req.apiKey, version: API_VERSION }));

/** โครงการทั้งหมด + จำนวนห้องตามสถานะกลาง */
integrationRouter.get("/api/integration/v1/projects", requireApiKey("read:projects"), async (_req, res) => {
  const [projects, rooms] = await Promise.all([
    prisma.project.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { buildings: { select: { name: true, code: true, floorsCount: true }, orderBy: { sortOrder: "asc" } } } }),
    prisma.room.findMany({ select: { project: true, status: true, note: true, type: true } }),
  ]);
  const byName = new Map<string, typeof rooms>();
  for (const r of rooms) { const k = r.project.trim().toLowerCase(); if (!byName.has(k)) byName.set(k, []); byName.get(k)!.push(r); }
  const known = new Set(projects.map((p) => p.name.trim().toLowerCase()));
  const data = projects.map((p) => ({ id: p.id, name: p.name, code: p.code, type: p.type, status: p.status, developer: p.developer, location: p.location, buildings: p.buildings, units: countUnits(byName.get(p.name.trim().toLowerCase()) ?? []) }));
  for (const [k, list] of byName) if (!known.has(k)) data.push({ id: "", name: list[0].project, code: "", type: "", status: "active", developer: "", location: "", buildings: [], units: countUnits(list) });
  res.json({ ok: true, version: API_VERSION, data });
});

/**
 * บัญชีเอเจนซี่ที่ผูกกับ Agency.code ของ Agency Care แล้ว + โครงการที่มีสิทธิ์ (Agency Care ดึงไปสร้างบัญชีผู้ใช้ภายนอก)
 * ต้องใช้ scope read:agency-users (ไม่อยู่ในค่าเริ่มต้นของคีย์) · อ่านอย่างเดียว · ไม่ส่งรหัสผ่าน อีเมล เบอร์ หรือข้อมูลลูกค้า
 * ส่งเฉพาะบัญชีที่ติ๊ก Agency และมี agencyCode — ไม่เปิดเผยบัญชีพนักงาน
 * updatedSince นับทั้งการแก้บัญชีและการแก้สิทธิ์โครงการของบัญชีนั้น
 */
const AGENCY_USER_LIMIT = 200;
const agencyUserBase: Prisma.UserWhereInput = { isAgency: true, agencyCode: { not: null } };

async function loadAgencyUsers(where: Prisma.UserWhereInput, skip: number, take: number) {
  const users = await prisma.user.findMany({ where, orderBy: { id: "asc" }, skip, take, select: { id: true, name: true, agencyCode: true, updatedAt: true, suspendedAt: true } });
  const ids = users.map((u) => u.id.toLowerCase());
  const [permissions, projects] = await Promise.all([
    ids.length ? prisma.agencyPermission.findMany({ where: { agencyId: { in: ids } }, select: { agencyId: true, projectId: true, status: true, updatedAt: true } }) : [],
    prisma.project.findMany({ select: { code: true, name: true, status: true } }),
  ]);
  return users.map((u) => agencyUserOut(u, permissions, PROJECTS_LIST, projects)).filter((u): u is NonNullable<typeof u> => u !== null);
}

integrationRouter.get("/api/integration/v1/agency-users", requireApiKey("read:agency-users"), async (req: IntegrationRequest, res) => {
  const q = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(AGENCY_USER_LIMIT).default(100), updatedSince: z.string().trim().default("") }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: "Invalid query", details: q.error.flatten() });
  const f = q.data;
  const since = dateOrNull(f.updatedSince);
  if (f.updatedSince && !since) return res.status(400).json({ error: "updatedSince must be an ISO date" });
  let where: Prisma.UserWhereInput = agencyUserBase;
  if (since) {
    const changed = await prisma.agencyPermission.findMany({ where: { updatedAt: { gte: since } }, select: { agencyId: true }, distinct: ["agencyId"] });
    where = { ...agencyUserBase, OR: [{ updatedAt: { gte: since } }, { id: { in: changed.map((c) => c.agencyId) } }] };
  }
  const [total, data] = await Promise.all([prisma.user.count({ where }), loadAgencyUsers(where, (f.page - 1) * f.limit, f.limit)]);
  res.json({ ok: true, version: API_VERSION, page: f.page, limit: f.limit, total, pages: Math.max(1, Math.ceil(total / f.limit)), data });
});

integrationRouter.get("/api/integration/v1/agency-users/:userId", requireApiKey("read:agency-users"), async (req: IntegrationRequest, res) => {
  // บัญชีที่ไม่ใช่เอเจนซี่ หรือยังไม่ผูกรหัส ตอบ 404 เหมือนไม่มี — ไม่บอกว่ามีบัญชีพนักงานชื่อนี้อยู่
  const [row] = await loadAgencyUsers({ ...agencyUserBase, id: String(req.params.userId).trim().toLowerCase() }, 0, 1);
  if (!row) return res.status(404).json({ error: "Agency user not found" });
  res.json({ ok: true, version: API_VERSION, data: row });
});

/**
 * ห้อง/ยูนิต — กรอง project, building, floor, status (ชื่อในระบบ), statusCode (สถานะกลาง), quota, agency, updatedSince (ISO)
 * แบ่งหน้า page/limit (สูงสุด 500) — ข้อมูลลูกค้าเฉพาะคีย์ที่มี read:units:pii
 */
integrationRouter.get("/api/integration/v1/units", requireApiKey("read:units"), async (req: IntegrationRequest, res) => {
  const q = pageQuery.extend({
    project: z.string().trim().max(200).default(""), building: z.string().trim().max(100).default(""), floor: z.string().trim().max(20).default(""),
    status: z.string().trim().max(30).default(""), statusCode: z.string().trim().max(20).default(""), quota: z.string().trim().max(5).default(""), agency: z.string().trim().max(120).default(""),
    updatedSince: z.string().trim().default(""), unit: z.string().trim().max(50).default(""),
  }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: "Invalid query", details: q.error.flatten() });
  const f = q.data;
  const since = dateOrNull(f.updatedSince);
  if (f.updatedSince && !since) return res.status(400).json({ error: "updatedSince must be an ISO date" });
  const where: Prisma.RoomWhereInput = {
    ...projectWhere(f.project),
    ...(f.building ? { building: { equals: f.building, mode: "insensitive" } } : {}),
    ...(f.floor ? { floor: f.floor } : {}),
    ...(f.status ? { status: { equals: f.status, mode: "insensitive" } } : {}),
    ...(f.quota ? { quota: { equals: f.quota, mode: "insensitive" } } : {}),
    ...(f.agency ? { agency: { contains: f.agency, mode: "insensitive" } } : {}),
    ...(f.unit ? { room: { equals: f.unit, mode: "insensitive" } } : {}),
    ...(since ? { lastUpdate: { gte: since } } : {}),
  };
  const pii = req.apiKey!.scopes.includes("read:units:pii");
  const code = f.statusCode.toUpperCase();
  if (code) {
    // สถานะกลางคำนวณจาก status + note → กรองในหน่วยความจำ
    const all = await prisma.room.findMany({ where, orderBy: [{ project: "asc" }, { sortOrder: "asc" }, { room: "asc" }] });
    const hit = all.filter((r) => unifiedStatus(r) === code);
    const start = (f.page - 1) * f.limit;
    return res.json({ ok: true, version: API_VERSION, page: f.page, limit: f.limit, total: hit.length, pages: Math.max(1, Math.ceil(hit.length / f.limit)), data: hit.slice(start, start + f.limit).map((r) => unitOut(r, pii)) });
  }
  const [total, rows] = await Promise.all([
    prisma.room.count({ where }),
    prisma.room.findMany({ where, orderBy: [{ project: "asc" }, { sortOrder: "asc" }, { room: "asc" }], skip: (f.page - 1) * f.limit, take: f.limit }),
  ]);
  res.json({ ok: true, version: API_VERSION, page: f.page, limit: f.limit, total, pages: Math.max(1, Math.ceil(total / f.limit)), data: rows.map((r) => unitOut(r, pii)) });
});

integrationRouter.get("/api/integration/v1/units/:project/:unit", requireApiKey("read:units"), async (req: IntegrationRequest, res) => {
  const row = await prisma.room.findFirst({ where: { ...projectWhere(String(req.params.project)), room: { equals: String(req.params.unit), mode: "insensitive" } } });
  if (!row) return res.status(404).json({ error: "Unit not found" });
  res.json({ ok: true, version: API_VERSION, data: unitOut(row, req.apiKey!.scopes.includes("read:units:pii")) });
});

/**
 * เหตุการณ์เปลี่ยนสถานะ (จาก BookingLog) — รูปแบบเดียวกับ webhook เดิม: id = log:<id> (ใช้กันซ้ำได้)
 * since (ISO) หรือ cursor (id ของเหตุการณ์ล่าสุดที่รับไปแล้ว) + limit (สูงสุด 500) — เรียงเก่า→ใหม่, hasMore/nextCursor สำหรับดึงต่อ
 */
integrationRouter.get("/api/integration/v1/events", requireApiKey("read:events"), async (req, res) => {
  const q = z.object({ since: z.string().trim().default(""), cursor: z.string().trim().default(""), project: z.string().trim().max(200).default(""), limit: z.coerce.number().int().min(1).max(500).default(200), type: z.string().trim().default("") }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: "Invalid query", details: q.error.flatten() });
  const f = q.data;
  const since = dateOrNull(f.since);
  if (f.since && !since) return res.status(400).json({ error: "since must be an ISO date" });
  let cursorAt: Date | null = null;
  const cursorId = f.cursor.replace(/^log:/, "");
  if (cursorId) {
    const c = await prisma.bookingLog.findUnique({ where: { id: cursorId }, select: { createdAt: true } });
    if (!c) return res.status(400).json({ error: "Unknown cursor" });
    cursorAt = c.createdAt;
  }
  const where: Prisma.BookingLogWhereInput = {
    ...(f.project ? { project: { equals: canonicalProjectName(f.project).name || f.project, mode: "insensitive" } } : {}),
    ...(since ? { createdAt: { gte: since } } : {}),
    ...(cursorAt ? { OR: [{ createdAt: { gt: cursorAt } }, { createdAt: cursorAt, id: { gt: cursorId } }] } : {}),
  };
  const logs = await prisma.bookingLog.findMany({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: f.limit + 1, include: { roomRef: true } });
  const hasMore = logs.length > f.limit;
  const page = logs.slice(0, f.limit);
  const data = page.map((log) => {
    const payload = (log.payload ?? {}) as Record<string, unknown>;
    const ev = buildBookingEvent({ id: `log:${log.id}`, room: log.roomRef, fromStatus: log.fromStatus, toStatus: log.toStatus, reason: "replay", occurredAt: log.createdAt, byUser: log.byUser ? { uid: log.byUser, name: log.byUser, isAgency: false } : null });
    if (typeof payload.Agency === "string") ev.agency = payload.Agency.trim();
    if (typeof payload.Sale === "string") ev.sale = payload.Sale.trim();
    if (typeof payload.Quota === "string") ev.quota = payload.Quota.toUpperCase();
    if (typeof payload.BookingID === "string") ev.bookingRef = payload.BookingID;
    const fromCode = unifiedStatus({ status: log.fromStatus, note: "" });
    const toCode = unifiedStatus({ status: log.toStatus, note: log.roomRef.note });
    return { ...ev, reason: "log", fromStatusCode: fromCode, toStatusCode: toCode, sale_effect: toCode === "SOLD" && fromCode !== "SOLD" ? 1 : fromCode === "SOLD" && toCode !== "SOLD" ? -1 : 0 };
  }).filter((e) => !f.type || e.type === f.type);
  res.json({ ok: true, version: API_VERSION, count: data.length, hasMore, nextCursor: page.length ? `log:${page[page.length - 1].id}` : f.cursor || null, data });
});

/** ยอดขายสรุปต่อเอเจนซี่ (นับจากห้องที่ขายแล้วในปัจจุบัน) — since จำกัดเฉพาะการจองตั้งแต่วันที่ */
integrationRouter.get("/api/integration/v1/agencies/sales", requireApiKey("read:agencies"), async (req, res) => {
  const q = z.object({ since: z.string().trim().default(""), project: z.string().trim().max(200).default(""), agency: z.string().trim().max(120).default("") }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: "Invalid query" });
  const since = dateOrNull(q.data.since);
  const rooms = await prisma.room.findMany({
    where: { ...projectWhere(q.data.project), agency: q.data.agency ? { equals: q.data.agency, mode: "insensitive" } : { not: "" }, ...(since ? { bookingTime: { gte: since } } : {}) },
    select: { project: true, room: true, status: true, note: true, agency: true, sale: true, quota: true, price: true, priceTC: true, priceFQ: true, priceTQ: true, bookingTime: true, lastUpdate: true },
  });
  const priceOf = (r: (typeof rooms)[number]) => (r.quota === "FQ" ? r.priceFQ : r.quota === "TQ" ? r.priceTQ : r.priceTC) || r.price || 0;
  const map = new Map<string, { agency: string; sold: number; booked: number; reserved: number; holding: number; salesValue: number; lastSaleAt: string | null; projects: Record<string, number>; units: { project: string; unit: string; statusCode: string; price: number; sale: string; bookingTime: string | null }[] }>();
  for (const r of rooms) {
    const code = unifiedStatus(r);
    if (!["SOLD", "BOOKED", "RESERVED", "HOLDING"].includes(code)) continue;
    const k = r.agency.trim().toLowerCase();
    if (!map.has(k)) map.set(k, { agency: r.agency.trim(), sold: 0, booked: 0, reserved: 0, holding: 0, salesValue: 0, lastSaleAt: null, projects: {}, units: [] });
    const a = map.get(k)!;
    if (code === "SOLD") { a.sold++; a.salesValue += priceOf(r); a.projects[r.project] = (a.projects[r.project] ?? 0) + 1; const t = (r.bookingTime ?? r.lastUpdate).toISOString(); if (!a.lastSaleAt || t > a.lastSaleAt) a.lastSaleAt = t; }
    else if (code === "BOOKED") a.booked++; else if (code === "RESERVED") a.reserved++; else a.holding++;
    a.units.push({ project: r.project, unit: r.room, statusCode: code, price: priceOf(r), sale: r.sale, bookingTime: r.bookingTime?.toISOString() ?? null });
  }
  res.json({ ok: true, version: API_VERSION, generatedAt: new Date().toISOString(), count: map.size, data: [...map.values()].sort((a, b) => b.sold - a.sold || a.agency.localeCompare(b.agency)) });
});

/** ใบเสนอราคาที่ออกแล้ว — since (createdAt), agency, project */
integrationRouter.get("/api/integration/v1/quotations", requireApiKey("read:quotations"), async (req: IntegrationRequest, res) => {
  const q = pageQuery.extend({ since: z.string().trim().default(""), agency: z.string().trim().max(120).default(""), project: z.string().trim().max(200).default("") }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: "Invalid query" });
  const f = q.data;
  const since = dateOrNull(f.since);
  const where: Prisma.QuotationWhereInput = {
    ...(since ? { createdAt: { gte: since } } : {}),
    ...(f.agency ? { OR: [{ agency: { equals: f.agency, mode: "insensitive" } }, { agencyId: f.agency }] } : {}),
    ...(f.project ? { project: { equals: canonicalProjectName(f.project).name || f.project, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await Promise.all([prisma.quotation.count({ where }), prisma.quotation.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.limit, take: f.limit })]);
  // ชื่อลูกค้า (contactName) ส่งเฉพาะคีย์ที่ได้ read:quotations:pii — เหมือน read:units:pii ของห้อง
  // อีเมล เบอร์ และ customerId ไม่ส่งออกทางนี้เลย (customerId ในฟอร์มคือเบอร์โทร)
  const pii = req.apiKey!.scopes.includes("read:quotations:pii");
  res.json({
    ok: true, version: API_VERSION, page: f.page, limit: f.limit, total, pages: Math.max(1, Math.ceil(total / f.limit)),
    data: rows.map((r) => ({ quotationNo: r.quotationNo, project: r.project, unit: r.unit, date: r.date, expireDate: r.expireDate, status: r.status, quota: r.quota, agency: r.agency, agencyId: r.agencyId, salesPerson: r.salesPerson, createdBy: r.createdBy, createdAt: r.createdAt.toISOString(), ...(pii ? { customer: r.contactName } : {}) })),
  });
});

// ---------- จัดการ API key (admin ในระบบ Booking) ----------

integrationRouter.get("/api/admin/integration-keys", requireAdmin, async (_req, res) => {
  const rows = await prisma.integrationKey.findMany({ orderBy: { createdAt: "desc" } });
  res.json({ status: "success", scopes: INTEGRATION_SCOPES, data: rows.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: normalizeScopes(k.scopes), enabled: k.enabled && !k.revokedAt, lastUsedAt: k.lastUsedAt?.toISOString() ?? null, useCount: k.useCount, createdBy: k.createdBy, createdAt: k.createdAt.toISOString(), revokedAt: k.revokedAt?.toISOString() ?? null })) });
});

/** สร้างคีย์ใหม่ — คืนคีย์เต็มครั้งเดียว */
integrationRouter.post("/api/admin/integration-keys", requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = z.object({ name: z.string().trim().min(1).max(80), scopes: z.array(z.string()).optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "name required (max 80 chars)" });
  const scopes = parsed.data.scopes ? normalizeScopes(parsed.data.scopes) : DEFAULT_SCOPES;
  if (!scopes.length) return res.status(400).json({ error: "Choose at least one scope" });
  const gen = generateKey();
  const row = await prisma.integrationKey.create({ data: { name: parsed.data.name, prefix: gen.prefix, keyHash: gen.keyHash, scopes, createdBy: req.user ? req.user.name || req.user.uid : "" } });
  void recordAudit({ action: "integration.key", actor: actorOf(req.user), req, targetType: "integration_key", targetId: row.id, summary: `สร้าง API key "${row.name}"`, meta: { event: "create", prefix: row.prefix, scopes } });
  res.status(201).json({ status: "success", key: gen.key, data: { id: row.id, name: row.name, prefix: row.prefix, scopes, enabled: true, createdAt: row.createdAt.toISOString() } });
});

integrationRouter.patch("/api/admin/integration-keys/:id", requireAdmin, async (req: AuthedRequest, res) => {
  const row = await prisma.integrationKey.findUnique({ where: { id: String(req.params.id) } });
  if (!row) return res.status(404).json({ error: "Key not found" });
  const parsed = z.object({ name: z.string().trim().min(1).max(80).optional(), scopes: z.array(z.string()).optional(), enabled: z.boolean().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });
  const b = parsed.data;
  const updated = await prisma.integrationKey.update({ where: { id: row.id }, data: { ...(b.name !== undefined ? { name: b.name } : {}), ...(b.scopes !== undefined ? { scopes: normalizeScopes(b.scopes) } : {}), ...(b.enabled !== undefined ? { enabled: b.enabled } : {}) } });
  void recordAudit({ action: "integration.key", actor: actorOf(req.user), req, targetType: "integration_key", targetId: updated.id, summary: `แก้ไข API key "${updated.name}"`, meta: { event: "update", changed: Object.keys(b), enabled: updated.enabled } });
  res.json({ status: "success", data: { id: updated.id, name: updated.name, scopes: normalizeScopes(updated.scopes), enabled: updated.enabled && !updated.revokedAt } });
});

/** เพิกถอนคีย์ (ใช้ต่อไม่ได้ทันที) */
integrationRouter.delete("/api/admin/integration-keys/:id", requireAdmin, async (req: AuthedRequest, res) => {
  const row = await prisma.integrationKey.findUnique({ where: { id: String(req.params.id) } });
  if (!row) return res.status(404).json({ error: "Key not found" });
  await prisma.integrationKey.update({ where: { id: row.id }, data: { enabled: false, revokedAt: new Date() } });
  void recordAudit({ action: "integration.key", actor: actorOf(req.user), req, targetType: "integration_key", targetId: row.id, summary: `เพิกถอน API key "${row.name}"`, meta: { event: "revoke", prefix: row.prefix } });
  res.json({ status: "success" });
});
