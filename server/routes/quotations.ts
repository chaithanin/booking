import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { currentFlags, requireAuth, requireFunction, userHasFunction, type AuthedRequest } from "../auth";
import { checkRoomAvailableInMango, mangoCheckMode } from "../lib/mangoAvailability";
import { parseDiscountFromRemark } from "../../src/lib/quotation";

export const quotationsRouter = Router();

export const toClient = (q: {
  project: string; quotationNo: string; date: string; agency: string; customerId: string; contactName: string; email: string;
  quota: string; phone: string; status: string; expireDate: string; salesPerson: string; unit: string; remark: string;
  agencyId: string; createdBy: string; createdAt: Date;
}) => ({
  Project: q.project,
  QuotationNo: q.quotationNo,
  Date: q.date,
  Agency: q.agency,
  CustomerID: q.customerId,
  ContactName: q.contactName,
  Email: q.email,
  Quota: q.quota,
  Phone: q.phone,
  Status: q.status,
  ExpireDate: q.expireDate,
  SalesPerson: q.salesPerson,
  Unit: q.unit,
  Remark: q.remark,
  agency_id: q.agencyId,
  created_by: q.createdBy,
  created_at: q.createdAt.toISOString(),
});

/**
 * ปิดบังข้อมูลลูกค้าในใบเสนอราคา เมื่อผู้เรียกไม่มีสิทธิ์ customer.view
 * ตารางห้องปิดบังข้อมูลนี้อยู่แล้ว (scopeRooms → maskClientRoom) แต่ใบเสนอราคาเป็นอีกทางหนึ่ง
 * ที่เข้าถึงชื่อ/อีเมล/เบอร์โทร/รหัสลูกค้าได้ จึงต้องใช้กติกาเดียวกัน
 * เอเจนซี่ยังเห็นของใบที่ตัวเองออก (ลูกค้าของตัวเอง) — การกรองเจ้าของทำที่ชั้น query อยู่แล้ว
 */
/**
 * เอเจนซี่ออกใบเสนอราคาได้เองเฉพาะราคามาตรฐาน (BK-05)
 * ส่วนลดต้องไปทาง /api/quotation-requests ให้ทีมเราอนุมัติก่อน
 */
export const agencyDirectIssueError = (isAgencyOnly: boolean, remark: string) =>
  isAgencyOnly && parseDiscountFromRemark(remark) > 0
    ? { status: 403, error: "เอเจนซี่ออกใบเสนอราคาที่มีส่วนลดเองไม่ได้ ต้องส่งขออนุมัติส่วนลด", code: "AGENCY_DISCOUNT_NEEDS_APPROVAL" }
    : null;

export const PRIVATE_QUOTATION_FIELDS = ["CustomerID", "ContactName", "Email", "Phone"] as const;
export function maskQuotation(q: ReturnType<typeof toClient>): ReturnType<typeof toClient> {
  return { ...q, CustomerID: "", ContactName: "", Email: "", Phone: "" };
}

/** รายการใบเสนอราคาที่ออกแล้ว — เอเจนซี่เห็นเฉพาะของตัวเอง */
quotationsRouter.get("/api/quotations", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const flags = await currentFlags(user);
  const isAgencyOnly = flags.isAgency && !flags.isAdmin;
  const where = isAgencyOnly
    ? { OR: [{ agencyId: user.uid }, { createdBy: user.name }, { createdBy: user.uid }, { agency: { equals: user.name, mode: "insensitive" as const } }] }
    : {};
  const rows = await prisma.quotation.findMany({ where, orderBy: { createdAt: "asc" } });
  // เอเจนซี่เห็นได้เฉพาะของตัวเอง (กรองที่ where แล้ว) จึงเห็นข้อมูลลูกค้าของตัวเองได้
  // ผู้ใช้ภายในที่ไม่มีสิทธิ์ customer.view ให้ปิดบังข้อมูลลูกค้า เหมือนตารางห้อง
  const canSeeCustomer = flags.isAdmin || isAgencyOnly || (await userHasFunction(user, "customer.view"));
  const data = rows.map(toClient);
  res.json({ status: "success", data: canSeeCustomer ? data : data.map(maskQuotation) });
});

/** ตรวจเลขซ้ำก่อนบันทึก — ต้องมีสิทธิ์ออกใบเสนอราคา ไม่งั้นใช้ไล่เดาเลขที่ออกไปแล้วได้ */
quotationsRouter.get("/api/quotations/exists", requireFunction("quotation.create"), async (req, res) => {
  const no = String(req.query.no ?? "").trim();
  if (!no) return res.json({ exists: false });
  const found = await prisma.quotation.findUnique({ where: { quotationNo: no } });
  res.json({ exists: !!found });
});

/** หาอาคารของห้องจากฐานข้อมูล Booking เพื่อให้จับคู่กับ Mango ได้แม่นขึ้น (เลขห้องซ้ำกันข้ามอาคารได้) */
async function buildingOf(project: string, unit: string) {
  if (!project || !unit) return "";
  const row = await prisma.room.findFirst({ where: { project, room: unit }, select: { building: true } });
  return row?.building ?? "";
}

/**
 * ตรวจกับ Mango ว่าห้องยังว่างอยู่ไหม ก่อนออกใบเสนอราคา
 * ใช้ก่อนบันทึกจริง และให้หน้าจอเรียกล่วงหน้าเพื่อเตือนผู้ใช้ตั้งแต่เลือกห้อง
 */
quotationsRouter.get("/api/quotations/room-status", requireAuth, async (req, res) => {
  const project = String(req.query.project ?? "").trim();
  const unit = String(req.query.unit ?? "").trim();
  const building = String(req.query.building ?? "").trim() || (await buildingOf(project, unit));
  const result = await checkRoomAvailableInMango(project, unit, building);
  res.json({ status: "success", data: { project, unit, building, mode: mangoCheckMode(), ...result } });
});

quotationsRouter.post("/api/quotations", requireFunction("quotation.create"), async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const quotationNo = String(b.QuotationNo ?? "").trim();
  if (!quotationNo) return res.status(400).json({ error: "QuotationNo required" });
  if (await prisma.quotation.findUnique({ where: { quotationNo } })) return res.status(409).json({ error: "Quotation number already exists" });
  const s = (k: string) => String(b[k] ?? "");

  const flags = await currentFlags(req.user!);
  const blocked = agencyDirectIssueError(flags.isAgency && !flags.isAdmin, s("Remark"));
  if (blocked) return res.status(blocked.status).json({ error: blocked.error, code: blocked.code });

  // ห้ามออกใบเสนอราคาให้ห้องที่ไม่ว่างแล้วใน Mango — Mango เป็นต้นทางความจริงของสถานะห้อง
  const mode = mangoCheckMode();
  if (mode !== "off") {
    const project = s("Project");
    const unit = s("Unit");
    const check = await checkRoomAvailableInMango(project, unit, await buildingOf(project, unit));
    if (check.checked && check.available === false) {
      return res.status(409).json({
        error: `ออกใบเสนอราคาไม่ได้ ห้อง ${unit} ${check.reason}`,
        code: "MANGO_ROOM_NOT_AVAILABLE",
        mango: check,
      });
    }
    if (!check.checked && mode === "strict") {
      return res.status(503).json({
        error: `ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (${check.reason})`,
        code: "MANGO_CHECK_UNAVAILABLE",
        mango: check,
      });
    }
    if (!check.checked) console.warn(`[quotation] ข้ามการตรวจกับ Mango: ${check.reason}`);
  }

  const q = await prisma.quotation.create({
    data: {
      project: s("Project"),
      quotationNo,
      date: s("Date"),
      agency: s("Agency"),
      customerId: s("CustomerID"),
      contactName: s("ContactName"),
      email: s("Email"),
      quota: s("Quota"),
      phone: s("Phone"),
      status: s("Status") || "Issued",
      expireDate: s("ExpireDate"),
      salesPerson: s("SalesPerson"),
      unit: s("Unit"),
      remark: s("Remark"),
      // ผู้ออกและเอเจนซี่มาจากผู้ที่ล็อกอินอยู่เท่านั้น เดิมรับจาก body ทำให้ปลอมชื่อผู้ออกได้
      // และเอเจนซี่ตั้ง agency_id เป็นของรายอื่นเพื่อให้ใบของตัวเองไปโผล่ในรายการของเจ้านั้นได้
      agencyId: req.user!.isAgency ? req.user!.uid : "",
      createdBy: req.user!.name,
    },
  });
  res.status(201).json({ status: "success", data: toClient(q) });
});

// ---------- คำขออนุมัติใบเสนอราคาจากเอเจนซี่ ----------

quotationsRouter.get("/api/quotation-requests", requireAuth, async (req: AuthedRequest, res) => {
  const status = req.query.status ? String(req.query.status) : undefined;
  const rows = await prisma.quotationRequest.findMany({ where: status ? { status } : {}, orderBy: { createdAt: "desc" } });
  const user = req.user!;
  const data = rows
    .map((r) => ({ ...(r.data as Record<string, unknown>), id: r.id, status: r.status, createdAt: r.createdAt.toISOString() }) as Record<string, unknown>)
    .filter((r) => (user.isAgency && !user.isAdmin ? r.createdBy === user.name || r.createdBy === user.uid || r.agency === user.name : true));
  res.json({ status: "success", data });
});

quotationsRouter.post("/api/quotation-requests", requireFunction("quotation.create"), async (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const id = String(body.id ?? `QT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Date.now().toString().slice(-4)}`);
  if (await prisma.quotationRequest.findUnique({ where: { id } })) return res.status(409).json({ error: "Request id already exists" });
  // createdBy มาจากผู้ที่ล็อกอินอยู่เท่านั้น — เดิมรับจาก body จึงอ้างชื่อคนอื่นเป็นผู้ขอได้
  const data = { ...body, id, status: "pending", createdBy: req.user!.name, createdById: req.user!.uid };
  const row = await prisma.quotationRequest.create({ data: { id, status: "pending", data: data as Prisma.InputJsonValue } });
  res.status(201).json({ status: "success", data: { ...(row.data as object), id: row.id } });
});

quotationsRouter.put("/api/quotation-requests/:id/status", requireFunction("quotation.approve"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.isAgency && !user.isAdmin) return res.status(403).json({ error: "Forbidden" });
  const id = String(req.params.id);
  const status = String(req.body?.status ?? "");
  if (!["approved", "rejected", "pending"].includes(status)) return res.status(400).json({ error: "Invalid status" });
  const row = await prisma.quotationRequest.findUnique({ where: { id } });
  if (!row) return res.status(404).json({ error: "Not found" });
  const current = row.data as Record<string, unknown>;
  const auditLog = Array.isArray(current.auditLog) ? (current.auditLog as unknown[]) : [];
  const reason = req.body?.reason ? String(req.body.reason) : undefined;
  // ผู้อนุมัติมาจาก token เท่านั้น เดิมรับ req.body.user จึงบันทึกชื่อคนอื่นเป็นผู้อนุมัติได้
  const entry = { status, timestamp: new Date().toISOString(), user: user.name, userId: user.uid, ...(reason ? { reason } : {}) };
  const data = { ...current, status, ...(reason ? { rejectReason: reason } : {}), auditLog: [...auditLog, entry] };
  const updated = await prisma.quotationRequest.update({ where: { id }, data: { status, data: data as Prisma.InputJsonValue } });
  res.json({ status: "success", data: { ...(updated.data as object), id: updated.id } });
});
