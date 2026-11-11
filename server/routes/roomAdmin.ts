import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db";
import { requireFunction, userHasFunction, type AuthedRequest } from "../auth";
import { buildBookingEvent, enqueueBookingEvent, scheduleDelivery } from "../lib/webhooks";
import { canonicalProjectName, normalizeStatus, toClientRoom } from "../lib/rooms";
import { clientIp } from "../lib/rateLimit";
import { summarizeRoomImages } from "../../src/lib/roomImages";
import type { Room as ClientRoomShape } from "../../src/types";

/**
 * Room Management API (หน้า Room Management)
 *   GET   /api/admin/rooms/list      — รายการห้องแบบแบ่งหน้า + ค้นหา/กรอง/เรียง ฝั่งเซิร์ฟเวอร์
 *   GET   /api/admin/rooms/facets    — ค่าตัวกรอง (โครงการ / ตึกตามโครงการ / ชั้น / ประเภท / โควตา / สถานะ)
 *   GET   /api/admin/rooms/missing-images — รายงานห้องที่ยังไม่มีรูปห้องจริง (รวมทุกแหล่ง: RoomDetail, Room.imageUrl, รูปที่ฝังในโค้ด)
 *   GET   /api/admin/rooms/:id       — ห้องเดียว (พร้อม version)
 *   PATCH /api/admin/rooms/:id       — แก้ไขบางฟิลด์ + ตรวจ version (optimistic concurrency) + audit log
 *   GET   /api/admin/rooms/:id/history — ประวัติการแก้ไขรายฟิลด์
 * สิทธิ์: room.view / room.edit / room.price_edit / room.status_edit (Admin ผ่านทุกอย่าง)
 */
export const roomAdminRouter = Router();

export const ROOM_STATUSES = ["Available", "Reserved", "Pending", "Waiting Payment", "Booked"] as const;
export const ROOM_QUOTAS = ["", "TC", "TQ", "FQ"] as const;

const SORTABLE: Record<string, keyof Prisma.RoomOrderByWithRelationInput> = {
  room: "room", project: "project", building: "building", floor: "floor", size: "sizeValue",
  price: "priceTC", priceTC: "priceTC", priceFQ: "priceFQ", priceTQ: "priceTQ", status: "status",
  quota: "quota", type: "type", customer: "customer", lastUpdate: "lastUpdate", updatedBy: "updatedBy",
};

const adminRoom = (r: Prisma.RoomGetPayload<Record<string, never>>) => ({
  id: r.id,
  ...toClientRoom(r),
  version: r.version,
  UpdatedBy: r.updatedBy,
});

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  search: z.string().trim().max(100).default(""),
  project: z.string().trim().max(200).default(""),
  building: z.string().trim().max(100).default(""),
  floor: z.string().trim().max(20).default(""),
  type: z.string().trim().max(100).default(""),
  quota: z.string().trim().max(10).default(""),
  status: z.string().trim().max(30).default(""),
  sort: z.string().trim().default("room"),
  order: z.enum(["asc", "desc"]).default("asc"),
});

function whereFrom(q: z.infer<typeof listQuery>): Prisma.RoomWhereInput {
  const and: Prisma.RoomWhereInput[] = [];
  if (q.project) and.push({ project: { equals: q.project, mode: "insensitive" } });
  if (q.building) and.push({ building: { equals: q.building, mode: "insensitive" } });
  if (q.floor) and.push({ floor: q.floor });
  if (q.type) and.push({ type: { equals: q.type, mode: "insensitive" } });
  if (q.quota) and.push({ quota: { equals: q.quota, mode: "insensitive" } });
  if (q.status) and.push({ status: q.status });
  if (q.search) {
    const s = q.search;
    and.push({
      OR: [
        { room: { contains: s, mode: "insensitive" } },
        { project: { contains: s, mode: "insensitive" } },
        { building: { contains: s, mode: "insensitive" } },
        { customer: { contains: s, mode: "insensitive" } },
        { type: { contains: s, mode: "insensitive" } },
        { note: { contains: s, mode: "insensitive" } },
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

roomAdminRouter.get("/api/admin/rooms/list", requireFunction("room.view"), async (req, res) => {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
  const q = parsed.data;
  const where = whereFrom(q);
  const sortField = SORTABLE[q.sort] ?? "room";
  // เรียงเลขห้องแบบตัวเลข (927 ก่อน 1004) ทำในหน่วยความจำเฉพาะหน้าที่ดึงมา — ฐานข้อมูลเรียงเป็นข้อความ
  const orderBy: Prisma.RoomOrderByWithRelationInput[] =
    sortField === "room"
      ? [{ project: q.order }, { building: q.order }, { sortOrder: q.order }, { room: q.order }]
      : [{ [sortField]: q.order } as Prisma.RoomOrderByWithRelationInput, { project: "asc" }, { room: "asc" }];
  const [total, rows] = await Promise.all([
    prisma.room.count({ where }),
    prisma.room.findMany({ where, orderBy, skip: (q.page - 1) * q.limit, take: q.limit }),
  ]);
  res.json({ status: "success", data: rows.map(adminRoom), total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)) });
});

roomAdminRouter.get("/api/admin/rooms/facets", requireFunction("room.view"), async (req, res) => {
  const project = String(req.query.project ?? "").trim();
  const building = String(req.query.building ?? "").trim();
  const scoped: Prisma.RoomWhereInput = project ? { project: { equals: project, mode: "insensitive" } } : {};
  const scopedB: Prisma.RoomWhereInput = building ? { ...scoped, building: { equals: building, mode: "insensitive" } } : scoped;
  const [projects, buildings, floors, types, quotas, statuses] = await Promise.all([
    prisma.room.groupBy({ by: ["project"], _count: { _all: true }, orderBy: { project: "asc" } }),
    prisma.room.groupBy({ by: ["building"], where: scoped, orderBy: { building: "asc" } }),
    prisma.room.groupBy({ by: ["floor"], where: scopedB, orderBy: { floor: "asc" } }),
    prisma.room.groupBy({ by: ["type"], where: scoped, orderBy: { type: "asc" } }),
    prisma.room.groupBy({ by: ["quota"], orderBy: { quota: "asc" } }),
    prisma.room.groupBy({ by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } }),
  ]);
  const numeric = (a: string, b: string) => (parseInt(a) || 0) - (parseInt(b) || 0) || a.localeCompare(b);
  res.json({
    status: "success",
    data: {
      projects: projects.map((p) => ({ name: p.project, count: p._count._all })),
      buildings: buildings.map((b) => b.building).filter(Boolean),
      floors: floors.map((f) => f.floor).filter(Boolean).sort(numeric),
      types: types.map((t) => t.type).filter(Boolean),
      quotas: quotas.map((q) => q.quota).filter(Boolean),
      statuses: statuses.map((s) => ({ name: s.status, count: s._count._all })),
    },
  });
});

/**
 * GET /api/admin/rooms/missing-images?project=&scope=photo|any
 * รายงานห้องที่ยังไม่มีรูป — รวมรูปจากทุกแหล่งเหมือนหน้า RoomDetailsModal:
 *   RoomDetail.images (อัปโหลดเอง), Room.imageUrl, รูปที่ฝังในโค้ด (/ROOM2, NAS map), แปลนตามประเภท (Marina, LOVEIT, LUMINA, Harmonia)
 * scope=photo (ค่าเริ่มต้น) = ห้องที่ไม่มี "รูปห้องจริง" (นับเฉพาะรูปถ่าย ไม่นับแปลน/เรนเดอร์)
 * scope=any            = ห้องที่ไม่มีรูปอะไรเลย (แม้แต่แปลน)
 * ไม่นับห้องประเภท Lobby/Robby
 */
roomAdminRouter.get("/api/admin/rooms/missing-images", requireFunction("room.view"), async (req, res) => {
  const scope = String(req.query.scope || "photo") === "any" ? "any" : "photo";
  const projectFilter = String(req.query.project || "").trim();
  const where: Prisma.RoomWhereInput = projectFilter ? { project: { equals: projectFilter, mode: "insensitive" } } : {};
  const [rooms, details] = await Promise.all([
    prisma.room.findMany({ where, orderBy: [{ project: "asc" }, { building: "asc" }, { sortOrder: "asc" }, { room: "asc" }] }),
    prisma.roomDetail.findMany({ select: { key: true, images: true } }),
  ]);
  const detailMap = new Map<string, string[]>();
  for (const d of details) {
    const imgs = Array.isArray(d.images) ? (d.images as unknown[]).map(String).filter(Boolean) : [];
    if (imgs.length) detailMap.set(d.key, imgs);
  }
  const summary: Record<string, { total: number; noPhoto: number; noImage: number }> = {};
  const rows: Record<string, unknown>[] = [];
  for (const r of rooms) {
    const c = toClientRoom(r);
    const type = String(c.Type || "").trim().toLowerCase();
    if (type === "lobby" || type === "robby") continue; // ไม่ใช่ห้องจริง
    const proj = c.Project || "";
    const s = (summary[proj] ||= { total: 0, noPhoto: 0, noImage: 0 });
    s.total++;
    const key = `${c.Project}_${c.Building}_${c.Room}`;
    const img = summarizeRoomImages(c as unknown as ClientRoomShape, detailMap.get(key) ?? []);
    const noPhoto = img.photos.length === 0;
    const noImage = noPhoto && img.plans.length === 0;
    if (noPhoto) s.noPhoto++;
    if (noImage) s.noImage++;
    if (scope === "photo" ? !noPhoto : !noImage) continue;
    rows.push({
      Project: proj, Building: c.Building, Floor: c.Floor, Room: c.Room, Type: c.Type, Size: c.Size, View: c.View,
      Status: c.Status, Quota: c.Quota || "", Note: c.Note || "",
      Photos: img.photos.length, Plans: img.plans.length, "Plan image": img.plans[0] || "",
    });
  }
  res.json({ status: "success", scope, total: rooms.length, count: rows.length, summary, data: rows });
});

roomAdminRouter.get("/api/admin/rooms/:id/history", requireFunction("room.view"), async (req, res) => {
  const id = String(req.params.id);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
  const rows = await prisma.roomAudit.findMany({ where: { roomId: id }, orderBy: { createdAt: "desc" }, take: limit });
  res.json({
    status: "success",
    data: rows.map((a) => ({
      id: a.id, field: a.field, oldValue: a.oldValue, newValue: a.newValue,
      userId: a.userId, userName: a.userName, ip: a.ip, createdAt: a.createdAt.toISOString(),
    })),
  });
});

roomAdminRouter.get("/api/admin/rooms/:id", requireFunction("room.view"), async (req, res) => {
  const room = await prisma.room.findUnique({ where: { id: String(req.params.id) } });
  if (!room) return res.status(404).json({ error: "Room not found" });
  res.json({ status: "success", data: adminRoom(room) });
});

const numberField = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const cleaned = typeof v === "number" ? String(v) : String(v).trim().replace(/,/g, "");
  const n = /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : NaN;
  if (!Number.isFinite(n) || n < 0) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "must be a non-negative number" }); return z.NEVER; }
  return n;
});
const text = (max = 500) => z.string().trim().max(max);

/** ฟิลด์ที่แก้ได้ผ่าน PATCH + กลุ่มสิทธิ์ที่ต้องใช้ */
const patchSchema = z.object({
  version: z.coerce.number().int().min(1).optional(),
  // general — room.edit
  Project: text(200).min(1).optional(),
  Building: text(100).optional(),
  Floor: text(20).optional(),
  Room: text(50).min(1, "Room number cannot be empty").optional(),
  Type: text(100).optional(),
  Size: numberField.optional(),
  View: text(200).optional(),
  Direction: text(50).optional(),
  ImageUrl: text(2000).optional(),
  Note: text(2000).optional(),
  Customer: text(200).optional(),
  Mobile: text(50).optional(),
  Sale: text(100).optional(),
  Agency: text(100).optional(),
  Payment: text(50).optional(),
  BookingID: text(100).optional(),
  // pricing — room.price_edit
  PriceTC: numberField.optional(),
  PriceFQ: numberField.optional(),
  PriceTQ: numberField.optional(),
  // ownership / status — room.status_edit
  Quota: z.string().trim().toUpperCase().refine((v) => (ROOM_QUOTAS as readonly string[]).includes(v), "Quota must be TC, TQ, FQ or empty").optional(),
  Status: z.string().trim().transform((v, ctx) => {
    const hit = ROOM_STATUSES.find((s) => s.toLowerCase() === v.toLowerCase());
    if (!hit) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Status must be Available, Reserved, Pending, Waiting Payment or Booked" }); return z.NEVER; }
    return normalizeStatus(hit);
  }).optional(),
}).strict();

const PRICE_KEYS = ["PriceTC", "PriceFQ", "PriceTQ"];
const STATUS_KEYS = ["Status", "Quota"];

roomAdminRouter.patch("/api/admin/rooms/:id", requireFunction("room.view"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const parsed = patchSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
    return res.status(400).json({ error: `Validation failed — ${issues.join("; ")}`, details: issues });
  }
  const { version, ...changes } = parsed.data;
  const keys = Object.keys(changes) as (keyof typeof changes)[];
  if (keys.length === 0) return res.status(400).json({ error: "No fields to update" });

  // สิทธิ์รายกลุ่มฟิลด์ (ตรวจฝั่งเซิร์ฟเวอร์เสมอ)
  const needs = new Set<string>();
  for (const k of keys) needs.add(PRICE_KEYS.includes(k) ? "room.price_edit" : STATUS_KEYS.includes(k) ? "room.status_edit" : "room.edit");
  for (const fn of needs) {
    if (!(await userHasFunction(user, fn))) return res.status(403).json({ error: `Forbidden - permission '${fn}' required` });
  }

  const id = String(req.params.id);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Room" WHERE "id" = ${id} FOR UPDATE`;
      if (rows.length === 0) throw Object.assign(new Error("Room not found"), { status: 404 });
      const current = (await tx.room.findUnique({ where: { id } }))!;
      if (version !== undefined && current.version !== version) {
        throw Object.assign(
          new Error("This room has been updated by another user. Please review the latest information before saving."),
          { status: 409, room: adminRoom(current) },
        );
      }

      const data: Prisma.RoomUpdateInput = {};
      const audits: { field: string; oldValue: string; newValue: string }[] = [];
      const set = (field: string, oldValue: unknown, newValue: unknown, apply: () => void) => {
        if (String(oldValue ?? "") === String(newValue ?? "")) return;
        audits.push({ field, oldValue: String(oldValue ?? ""), newValue: String(newValue ?? "") });
        apply();
      };
      if (changes.Project !== undefined) {
        const { name } = canonicalProjectName(changes.Project);
        set("project", current.project, name, () => { data.project = name; });
      }
      if (changes.Building !== undefined) set("building", current.building, changes.Building.toUpperCase(), () => { data.building = changes.Building!.toUpperCase(); });
      if (changes.Floor !== undefined) set("floor", current.floor, changes.Floor, () => { data.floor = changes.Floor; });
      if (changes.Room !== undefined) set("room", current.room, changes.Room.toUpperCase(), () => { data.room = changes.Room!.toUpperCase(); });
      if (changes.Type !== undefined) set("type", current.type, changes.Type, () => { data.type = changes.Type; });
      if (changes.Size !== undefined) set("size", current.size, String(changes.Size), () => { data.size = String(changes.Size); data.sizeValue = changes.Size; });
      if (changes.View !== undefined) set("view", current.view, changes.View, () => { data.view = changes.View; });
      if (changes.Direction !== undefined) set("direction", current.direction, changes.Direction, () => { data.direction = changes.Direction; });
      if (changes.ImageUrl !== undefined) set("imageUrl", current.imageUrl, changes.ImageUrl, () => { data.imageUrl = changes.ImageUrl; });
      if (changes.Note !== undefined) set("note", current.note, changes.Note, () => { data.note = changes.Note; });
      if (changes.Customer !== undefined) set("customer", current.customer, changes.Customer, () => { data.customer = changes.Customer; });
      if (changes.Mobile !== undefined) set("mobile", current.mobile, changes.Mobile, () => { data.mobile = changes.Mobile; });
      if (changes.Sale !== undefined) set("sale", current.sale, changes.Sale, () => { data.sale = changes.Sale; });
      if (changes.Agency !== undefined) set("agency", current.agency, changes.Agency, () => { data.agency = changes.Agency; });
      if (changes.Payment !== undefined) set("payment", current.payment, changes.Payment, () => { data.payment = changes.Payment; });
      if (changes.BookingID !== undefined) set("bookingId", current.bookingId, changes.BookingID, () => { data.bookingId = changes.BookingID; });
      if (changes.PriceTC !== undefined) set("priceTC", current.priceTC, changes.PriceTC, () => { data.priceTC = changes.PriceTC; });
      if (changes.PriceFQ !== undefined) set("priceFQ", current.priceFQ, changes.PriceFQ, () => { data.priceFQ = changes.PriceFQ; });
      if (changes.PriceTQ !== undefined) set("priceTQ", current.priceTQ, changes.PriceTQ, () => { data.priceTQ = changes.PriceTQ; });
      if (changes.Quota !== undefined) set("quota", current.quota, changes.Quota, () => { data.quota = changes.Quota; });
      if (changes.Status !== undefined) set("status", current.status, changes.Status, () => { data.status = changes.Status; });

      if (audits.length === 0) return { room: current, changed: [] as string[] };

      // ราคาหลัก = ราคา TC (หรือราคาโควตาแรกที่มี) ให้สอดคล้องกับ import
      const nextTC = data.priceTC ?? current.priceTC;
      const nextFQ = data.priceFQ ?? current.priceFQ;
      const nextTQ = data.priceTQ ?? current.priceTQ;
      data.price = (nextTC as number) || (nextFQ as number) || (nextTQ as number) || 0;
      data.lastUpdate = new Date();
      data.updatedBy = user.name || user.uid;
      data.version = { increment: 1 };

      const room = await tx.room.update({ where: { id }, data });
      await tx.roomAudit.createMany({
        data: audits.map((a) => ({
          roomId: id, roomCode: current.room, project: current.project, field: a.field, oldValue: a.oldValue, newValue: a.newValue,
          userId: user.uid, userName: user.name || user.uid, ip: clientIp(req),
        })),
      });
      if (data.status !== undefined) {
        const log = await tx.bookingLog.create({
          data: { roomId: id, roomCode: current.room, project: current.project, fromStatus: current.status, toStatus: room.status, byUser: user.uid, payload: { source: "room-management" } },
        });
        if (room.status !== current.status) {
          await enqueueBookingEvent(tx, buildBookingEvent({ id: `log:${log.id}`, room, previous: current, fromStatus: current.status, toStatus: room.status, reason: "admin_edit", byUser: user }));
        }
      }
      return { room, changed: audits.map((a) => a.field) };
    });
    scheduleDelivery();
    res.json({ status: "success", data: adminRoom(result.room), changed: result.changed });
  } catch (e) {
    const err = e as Error & { status?: number; room?: unknown; code?: string };
    if (err.code === "P2002") return res.status(400).json({ error: "A room with this project and room number already exists" });
    res.status(err.status ?? 500).json({ error: err.message || "Unable to update room information. Please try again.", ...(err.room ? { room: err.room } : {}) });
  }
});
