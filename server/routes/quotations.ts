import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { currentFlags, requireAuth, requireFunction, userHasFunction, type AuthedRequest } from "../auth";
import { actorOf, recordAudit } from "../lib/auditLog";
import { checkRoomAvailableInMango, mangoCheckMode } from "../lib/mangoAvailability";
import { approvedDiscountOf, canQuoteUnit, parseDiscountFromRemark, QUOTATION_UNAVAILABLE_CODE, QUOTATION_UNAVAILABLE_MESSAGE, quotaCode, quotationContactError, requestedDiscountOf, usedQuotationNoOf } from "../../src/lib/quotation";
import {
  agencyActor,
  buildAgencyEvent,
  discountRequestedEventId,
  lookupStandardPrice,
  quotationIssuedEventId,
  recordAgencyActivity,
  type DiscountRequestedEvent,
  type QuotationIssuedEvent,
} from "../lib/agencyActivity";
import {
  applyDecision,
  checkApprovedDiscountUse,
  markRequestUsed,
  resolveApprovedDiscount,
  sanitizeNewRequest,
  type IssueError,
} from "../lib/discountRequests";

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

type RoomLockClient = { $queryRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<unknown> };

/**
 * ตรวจสถานะห้องล่าสุดจากฐานข้อมูลก่อนออกใบเสนอราคา และล็อกแถวห้องแบบ FOR SHARE ไว้จนจบ transaction
 *  - การจอง/ขาย (/api/rooms/update) ล็อกแถวเดียวกันแบบ FOR UPDATE → สองฝั่งต้องต่อคิวกัน
 *    ใบเสนอราคาจึงไม่หลุดไปออกให้ห้องที่เพิ่งถูกจอง และการจองไม่แทรกกลางตอนที่กำลังออกใบ
 *  - เซลส์หลายคนออกใบให้ห้องว่างห้องเดียวกันพร้อมกันได้ (FOR SHARE ไม่ขวางกันเอง)
 *  - ห้องที่ไม่มีในฐานข้อมูล (กรอกเอง) ผ่าน — ไม่มีสถานะให้ตัดสิน เหมือนพฤติกรรมเดิม
 * @returns true = ออกใบได้
 */
export async function lockUnitForQuotation(tx: RoomLockClient, project: string, unit: string): Promise<boolean> {
  if (!project || !unit) return true;
  const rows = (await tx.$queryRaw`SELECT "status" FROM "Room" WHERE "project" = ${project} AND "room" = ${unit} FOR SHARE`) as { status: string }[];
  if (!rows.length) return true;
  return rows.every((r) => canQuoteUnit(r.status));
}

const unitUnavailable = (res: { status: (n: number) => { json: (b: unknown) => unknown } }) =>
  res.status(409).json({ error: QUOTATION_UNAVAILABLE_MESSAGE, code: QUOTATION_UNAVAILABLE_CODE });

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
  // สถานะห้องในฐานข้อมูล Booking เอง (ต้นทางของการจอง/ขายในระบบนี้) — ห้องที่ไม่ว่างออกใบใหม่ไม่ได้
  const row = project && unit ? await prisma.room.findFirst({ where: { project, room: unit }, select: { status: true } }) : null;
  res.json({ status: "success", data: { project, unit, building, mode: mangoCheckMode(), ...result, dbStatus: row?.status ?? null, quotable: row ? canQuoteUnit(row.status) : true } });
});

quotationsRouter.post("/api/quotations", requireFunction("quotation.create"), async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const quotationNo = String(b.QuotationNo ?? "").trim();
  if (!quotationNo) return res.status(400).json({ error: "QuotationNo required" });
  if (await prisma.quotation.findUnique({ where: { quotationNo } })) return res.status(409).json({ error: "Quotation number already exists" });
  const s = (k: string) => String(b[k] ?? "");

  // ชื่อลูกค้าต้องเป็นชื่อเต็ม และเบอร์/อีเมลในใบต้องเป็นของเอเจนซี่/ผู้ขาย (ไม่ใช่ลูกค้า) — กันข้ามกฎจากหน้าจอ
  const contactError = quotationContactError({ customerName: b.ContactName, phone: b.Phone, email: b.Email });
  if (contactError) return res.status(400).json({ error: contactError, code: "QUOTATION_CONTACT_INVALID" });

  const user = req.user!;
  const flags = await currentFlags(user);
  const isAgencyOnly = flags.isAgency && !flags.isAdmin;
  const discount = parseDiscountFromRemark(s("Remark"));
  const discountRequestId = String(b.discountRequestId ?? "").trim();

  // BK-07: เอเจนซี่ออกใบที่มีส่วนลดได้เฉพาะจากคำขอที่อนุมัติแล้วของตัวเอง และส่วนลดต้องเท่ากับที่อนุมัติ
  // ไม่มีคำขอแนบมา = ส่วนลดที่ใส่เอง → ปฏิเสธตาม BK-05 (agencyDirectIssueError) เหมือนเดิม
  let approvedRequest: Awaited<ReturnType<typeof prisma.quotationRequest.findUnique>> = null;
  if (isAgencyOnly && discount > 0 && discountRequestId) {
    approvedRequest = await prisma.quotationRequest.findUnique({ where: { id: discountRequestId } });
    const err = checkApprovedDiscountUse({
      request: approvedRequest,
      user: { uid: user.uid, name: user.name },
      discount,
      project: s("Project"),
      unit: s("Unit"),
      quota: s("Quota"),
      customerName: s("ContactName"),
    });
    if (err) return res.status(err.status).json({ error: err.error, code: err.code });
  } else {
    const blocked = agencyDirectIssueError(isAgencyOnly, s("Remark"));
    if (blocked) return res.status(blocked.status).json({ error: blocked.error, code: blocked.code });
  }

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

  const remark = approvedRequest && !s("Remark").includes(approvedRequest.id) ? `${s("Remark")}, Approval: ${approvedRequest.id}` : s("Remark");
  const quotationData = {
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
    remark,
    // ผู้ออกและเอเจนซี่มาจากผู้ที่ล็อกอินอยู่เท่านั้น เดิมรับจาก body ทำให้ปลอมชื่อผู้ออกได้
    // และเอเจนซี่ตั้ง agency_id เป็นของรายอื่นเพื่อให้ใบของตัวเองไปโผล่ในรายการของเจ้านั้นได้
    agencyId: user.isAgency ? user.uid : "",
    createdBy: user.name,
  };

  // ตรวจสถานะห้องล่าสุดในฐานข้อมูลอีกครั้ง "ในธุรกรรมเดียวกับที่บันทึกใบ" (ล็อกแถวห้องไว้) กันเซลส์สองคนชนกัน
  // ห้องที่จอง/ขายไปแล้วออกใบใหม่ไม่ได้ — ใบเดิมและประวัติไม่ถูกแตะ
  const UNAVAILABLE = Symbol("unit-unavailable");
  const ALREADY_USED: IssueError = { status: 409, code: "DISCOUNT_REQUEST_ALREADY_USED", error: "คำขอส่วนลดนี้ถูกใช้ออกใบเสนอราคาไปแล้ว" };
  let q;
  try {
    q = await prisma.$transaction(async (tx) => {
      if (!(await lockUnitForQuotation(tx, quotationData.project, quotationData.unit))) throw UNAVAILABLE;
      const created = await tx.quotation.create({ data: quotationData });
      if (approvedRequest) {
        // ออกใบ + ผูกเลขใบกับคำขอใน transaction เดียว — ใช้ updatedAt เป็นตัวล็อก กันกดออกสองใบจากคำขอเดียวพร้อมกัน
        const reqRow = approvedRequest;
        const marked = await tx.quotationRequest.updateMany({
          where: { id: reqRow.id, updatedAt: reqRow.updatedAt, status: reqRow.status },
          data: { data: markRequestUsed(reqRow, quotationNo, { uid: user.uid, name: user.name }) as Prisma.InputJsonValue },
        });
        if (marked.count !== 1) throw ALREADY_USED;
      }
      return created;
    });
  } catch (e) {
    if (e === UNAVAILABLE) return unitUnavailable(res);
    if (e === ALREADY_USED) return res.status(ALREADY_USED.status).json({ error: ALREADY_USED.error, code: ALREADY_USED.code });
    throw e;
  }
  res.status(201).json({ status: "success", data: toClient(q) });
  void recordAudit({
    action: "quotation.create",
    actor: actorOf(user),
    req,
    project: q.project,
    targetType: "quotation",
    targetId: q.quotationNo,
    summary: `ออกใบเสนอราคา ${q.quotationNo} ห้อง ${q.unit} (${q.quota})`,
    meta: { unit: q.unit, quota: q.quota, customerName: q.contactName, agency: q.agency, discount, discountRequestId: approvedRequest?.id ?? null },
  });

  // BK-08: แจ้ง Agency Care ว่าเอเจนซี่ออกใบเสนอราคา (หลังตอบผู้ใช้แล้ว ส่งไม่ได้ก็ไม่กระทบ)
  if (isAgencyOnly) {
    void (async () => {
      const actor = await agencyActor(user.uid);
      if (!actor) return;
      const price = await lookupStandardPrice(q.project, q.unit, q.quota);
      await recordAgencyActivity(
        buildAgencyEvent<QuotationIssuedEvent>("agency.quotation_issued", quotationIssuedEventId(q.quotationNo), actor, {
          quotationNo: q.quotationNo,
          project: q.project,
          room: q.unit,
          quota: quotaCode(q.quota),
          price,
          discount: approvedRequest ? discount : 0,
          customerName: q.contactName,
          discountRequestId: approvedRequest?.id ?? null,
        }),
      );
    })().catch((e) => console.warn("[activity] quotation_issued skipped:", (e as Error).message));
  }
});

// ---------- คำขออนุมัติใบเสนอราคา/คำขอส่วนลดจากเอเจนซี่ (BK-06, BK-07) ----------

/** ข้อมูลคำขอที่ส่งให้หน้าจอ — เติมตัวเลขที่คำนวณแล้ว (ส่วนลดที่ขอ/ที่อนุมัติ) ให้หน้าจอไม่ต้องเดาจากข้อมูลรุ่นเก่า */
export const requestToClient = (r: { id: string; status: string; data: unknown; createdAt: Date }) => {
  const d = (r.data && typeof r.data === "object" ? r.data : {}) as Record<string, unknown>;
  return {
    ...d,
    id: r.id,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    requestedDiscount: requestedDiscountOf(d),
    approvedDiscount: approvedDiscountOf(r.status, d),
    usedQuotationNo: usedQuotationNoOf(d) || null,
  } as Record<string, unknown>;
};

const clampPrice = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

quotationsRouter.get("/api/quotation-requests", requireAuth, async (req: AuthedRequest, res) => {
  const status = req.query.status ? String(req.query.status) : undefined;
  const rows = await prisma.quotationRequest.findMany({ where: status ? { status } : {}, orderBy: { createdAt: "desc" } });
  const user = req.user!;
  const data = rows
    .map(requestToClient)
    .filter((r) => (user.isAgency && !user.isAdmin ? r.createdById === user.uid || r.createdBy === user.name || r.createdBy === user.uid || r.agency === user.name : true));
  res.json({ status: "success", data });
});

quotationsRouter.post("/api/quotation-requests", requireFunction("quotation.create"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  // ตัดช่องที่ระบบเป็นคนเขียน (สถานะ ส่วนลดที่อนุมัติ เลขใบที่ใช้แล้ว ฯลฯ) ออกจาก body — คำขอใหม่เป็น pending เสมอ
  const body = sanitizeNewRequest((req.body ?? {}) as Record<string, unknown>);
  const id = String(body.id ?? `QT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Date.now().toString().slice(-4)}`);
  if (await prisma.quotationRequest.findUnique({ where: { id } })) return res.status(409).json({ error: "Request id already exists" });
  const flags = await currentFlags(user);
  const isAgencyOnly = flags.isAgency && !flags.isAdmin;
  // BK-06: ส่วนลดที่ "ขอ" (บังคับ 0..MAX_DISCOUNT) — เป็นแค่คำขอ ไม่มีผลกับใบเสนอราคาจนกว่าจะอนุมัติ
  const requestedDiscount = requestedDiscountOf(body);
  const pdf = (body.pdfData && typeof body.pdfData === "object" ? body.pdfData : {}) as Record<string, unknown>;
  const quota = String(body.quota ?? pdf.Quota ?? "").trim();
  const contactError = quotationContactError({ customerName: body.customerName ?? pdf.ContactName, phone: pdf.Phone, email: pdf.Email });
  if (contactError) return res.status(400).json({ error: contactError, code: "QUOTATION_CONTACT_INVALID" });
  // คำขอใบเสนอราคาก็คือการเริ่มออกใบ — ห้องที่จอง/ขายไปแล้วขอไม่ได้เหมือนกัน (ตรวจซ้ำตอนออกใบจริงใน POST /api/quotations)
  const reqProject = String(body.project ?? pdf.Project ?? "").trim();
  const reqUnit = String(body.room ?? pdf.Unit ?? "").trim();
  if (!(await lockUnitForQuotation(prisma as unknown as RoomLockClient, reqProject, reqUnit))) return unitUnavailable(res);
  const now = new Date();
  // createdBy มาจากผู้ที่ล็อกอินอยู่เท่านั้น — เดิมรับจาก body จึงอ้างชื่อคนอื่นเป็นผู้ขอได้
  const data = {
    ...body,
    id,
    status: "pending",
    requestedDiscount,
    ...(quota ? { quota } : {}),
    createdBy: user.name,
    createdById: user.uid,
    auditLog: [{ status: "submitted", timestamp: now.toISOString(), user: user.name, userId: user.uid, ...(requestedDiscount > 0 ? { requestedDiscount } : {}) }],
  };
  const row = await prisma.quotationRequest.create({ data: { id, status: "pending", data: data as Prisma.InputJsonValue } });
  res.status(201).json({ status: "success", data: requestToClient(row) });
  void recordAudit({
    action: "quotation.request",
    actor: actorOf(user),
    req,
    project: String(body.project ?? pdf.Project ?? ""),
    targetType: "quotation_request",
    targetId: id,
    summary: requestedDiscount > 0 ? `ขออนุมัติส่วนลด ${requestedDiscount}% (${id})` : `ส่งคำขออนุมัติใบเสนอราคา (${id})`,
    meta: { room: String(body.room ?? pdf.Unit ?? ""), quota, requestedDiscount, customerName: String(body.customerName ?? pdf.ContactName ?? "") },
  });

  // BK-08: แจ้ง Agency Care ว่ามีคำขอส่วนลดใหม่ (AC-01 แจ้งเตือนฝั่งโน้น)
  if (isAgencyOnly && requestedDiscount > 0) {
    void (async () => {
      const actor = await agencyActor(user.uid);
      if (!actor) return;
      const project = String(body.project ?? pdf.Project ?? "");
      const room = String(body.room ?? pdf.Unit ?? "");
      const price = (await lookupStandardPrice(project, room, quota)) || clampPrice(body.price);
      await recordAgencyActivity(
        buildAgencyEvent<DiscountRequestedEvent>("agency.discount_requested", discountRequestedEventId(id), actor, {
          requestId: id,
          quotationNo: String(body.quotationNo ?? pdf.QuotationNo ?? ""),
          project,
          room,
          quota: quotaCode(quota),
          price,
          requestedDiscount,
          customerName: String(body.customerName ?? pdf.ContactName ?? ""),
        }, now),
      );
    })().catch((e) => console.warn("[activity] discount_requested skipped:", (e as Error).message));
  }
});

/** หน้า Quotation Approvals ใน Booking (ใช้คู่กับ endpoint ผลอนุมัติจาก Agency Care ได้) */
quotationsRouter.put("/api/quotation-requests/:id/status", requireFunction("quotation.approve"), async (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.isAgency && !user.isAdmin) return res.status(403).json({ error: "Forbidden" });
  const id = String(req.params.id);
  const status = String(req.body?.status ?? "");
  if (!["approved", "rejected", "pending", "adjusted"].includes(status)) return res.status(400).json({ error: "Invalid status" });
  const row = await prisma.quotationRequest.findUnique({ where: { id } });
  if (!row) return res.status(404).json({ error: "Not found" });
  const current = (row.data ?? {}) as Record<string, unknown>;
  // ใบที่ออกจากคำขอนี้แล้วเปลี่ยนผลย้อนหลังไม่ได้ ไม่งั้นใบที่ส่งถึงลูกค้าไปแล้วจะไม่ตรงกับผลอนุมัติ
  const used = usedQuotationNoOf(current);
  if (used) return res.status(409).json({ error: `คำขอนี้ออกใบเสนอราคา ${used} ไปแล้ว เปลี่ยนผลไม่ได้`, code: "DISCOUNT_REQUEST_ALREADY_USED" });
  const decision = status as "approved" | "rejected" | "pending" | "adjusted";
  const resolved = resolveApprovedDiscount(decision, current, req.body?.approvedDiscount);
  if ("error" in resolved) return res.status(400).json({ error: resolved.error });
  const reason = req.body?.reason ? String(req.body.reason).slice(0, 1000) : undefined;
  // ผู้อนุมัติมาจาก token เท่านั้น เดิมรับ req.body.user จึงบันทึกชื่อคนอื่นเป็นผู้อนุมัติได้
  const data = applyDecision(current, { status: decision, approvedDiscount: resolved.value, reason, by: { id: user.uid, name: user.name }, at: new Date(), source: "booking" });
  const updated = await prisma.quotationRequest.updateMany({ where: { id, updatedAt: row.updatedAt }, data: { status, data: data as Prisma.InputJsonValue } });
  if (updated.count !== 1) return res.status(409).json({ error: "คำขอนี้ถูกแก้ไขพร้อมกันจากที่อื่น กรุณาโหลดใหม่", code: "REQUEST_CHANGED" });
  const fresh = await prisma.quotationRequest.findUnique({ where: { id } });
  void recordAudit({
    action: "quotation.decision",
    actor: actorOf(user),
    req,
    project: String(current.project ?? ""),
    targetType: "quotation_request",
    targetId: id,
    summary: `ตั้งสถานะคำขอ ${id} เป็น ${status}`,
    meta: { from: row.status, to: status, approvedDiscount: resolved.value, reason },
  });
  res.json({ status: "success", data: fresh ? requestToClient(fresh) : { ...data, id } });
});
