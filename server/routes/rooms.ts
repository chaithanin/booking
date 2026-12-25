import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { currentFlags, requireAdmin, requireAuth, requireFunction, userHasFunction, type AuthUser, type AuthedRequest } from "../auth";
import { createHash } from "node:crypto";
import { buildBookingEvent, enqueueBookingEvent, scheduleDelivery } from "../lib/webhooks";
import { computeQuota } from "../../src/lib/quota";
import { FQ_LIMIT_PERCENT, HOLD_STATUSES, INACTIVE_NOTE, ROOM_STATUSES, canonicalProjectName, disambiguateRoomCodes, isQuotaControlled, normalizeImportRow, normalizeStatus, parseStatus, pickProvided, planShortRoomCodes, providedFields, maskClientRoomPrices, toClientRoom, indexTypeInfo, typeInfoFor } from "../lib/rooms";
import { buildingResolver, renameRoomsInShapes, type PlanShape } from "../lib/projects";
import { scopeRooms, type AgencyScope, type ProjectScope, type UnitVisibility } from "../lib/roomScope";
import { clientIp } from "../lib/rateLimit";
import { actorOf, recordAudit } from "../lib/auditLog";

export const roomsRouter = Router();

const HOLD_MINUTES = Number(process.env.BOOKING_HOLD_MINUTES || 10);
const LOCK_MINUTES = 2;
const BOOKING_STATUSES = ["Pending", "Waiting Payment", "Booked"];

/**
 * สิทธิ์ที่ต้องมีเพื่อเปลี่ยนห้องไปแต่ละสถานะ (บังคับที่เซิร์ฟเวอร์)
 * ก่อนหน้านี้ /api/rooms/update ตรวจแค่ว่าล็อกอินอยู่ ใครก็เปลี่ยนสถานะห้องและล้างข้อมูลลูกค้าได้
 */
export const STATUS_FUNCTION: Record<string, string> = {
  Available: "reservation.cancel",
  Pending: "reservation.reserve",
  Reserved: "reservation.reserve",
  "Waiting Payment": "booking.create",
  Booked: "booking.confirm",
};

/** ฟิลด์ข้อมูลการจอง — แก้เมื่อไม่ได้เปลี่ยนสถานะ ก็ยังต้องมีสิทธิ์ทำรายการจอง */
const BOOKING_FIELDS = ["Customer", "Mobile", "Sale", "Agency", "Quota", "Payment", "BookingID"] as const;

/**
 * รวบรวมขอบเขตข้อมูลของผู้ใช้คนนี้ (สิทธิ์โครงการ + ขอบเขตเอเจนซี่ + สิทธิ์เห็นข้อมูลลูกค้า)
 * ดู lib/roomScope.ts สำหรับกติกา — ลอกจากฝั่ง client ทุกข้อเพื่อไม่ให้ผู้ใช้เดิมเห็นน้อยลง
 */
async function scopeOptionsFor(user: AuthUser) {
  // ธง isAdmin / isAgency อ่านจากฐานข้อมูล ไม่ใช่จาก token — ขอบเขตนี้คุมว่าเห็นห้องไหนและ
  // เห็นข้อมูลลูกค้าไหม ถ้าใช้ค่าใน token คนที่เพิ่งถูกถอดสิทธิ์ Admin จะยังเห็นทุกห้อง+ข้อมูลลูกค้า
  // ทั้งหมดจนกว่า token อายุ 7 วันจะหมด
  const [perm, flags] = await Promise.all([
    prisma.userPermission.findUnique({ where: { userId: user.uid } }),
    currentFlags(user),
  ]);
  const agencyRows = flags.isAgency ? await prisma.agencyPermission.findMany({ where: { agencyId: user.uid } }) : [];
  const functions = (perm?.functions ?? {}) as Record<string, unknown>;
  return {
    isAdmin: flags.isAdmin,
    isAgency: flags.isAgency,
    projects: perm ? ((perm.projects ?? {}) as Record<string, ProjectScope>) : null,
    agencyScopes: agencyRows.map((r): AgencyScope => ({ projectId: r.projectId, status: r.status, unitVisibility: (r.unitVisibility ?? {}) as UnitVisibility })),
    // ยังไม่ได้ตั้งสิทธิ์ไว้เลย = เห็นได้ (ค่าเริ่มต้นเดียวกับฝั่ง client) ไม่งั้นผู้ใช้เดิมจะมองไม่เห็นข้อมูลที่เคยเห็น
    canSeeCustomer: flags.isAdmin || !perm || functions["customer.view"] === true,
    // ราคาห้องที่ไม่ว่างเห็นได้เฉพาะ Admin / Dashboard (ใช้คิดยอดขาย) / ผู้แก้ราคา — ที่เหลือเห็นเฉพาะราคาห้องว่าง
    // ยังไม่ได้ตั้งสิทธิ์ = ค่าเริ่มต้นเดียวกับฝั่ง client (ใช้ Dashboard ได้) จึงเห็นเหมือนเดิม
    canSeeUnavailablePrices: flags.isAdmin || !perm || functions["report.view"] === true || functions["room.price_edit"] === true,
  };
}

/**
 * คืนสถานะห้องที่ค้าง Pending / Waiting Payment เกินกำหนดให้กลับเป็น Available (เหมือน logic 10 นาทีของระบบเดิม)
 *
 * ปล่อยเฉพาะห้องที่มีร่องรอยการทำรายการจริง (ชื่อลูกค้า เบอร์โทร เลขที่จอง หรือถูกล็อกอยู่)
 * เพราะตัวซิงก์ Mango เขียนสถานะเดียวกันนี้ให้ห้องที่ทำสัญญาแล้ว ซึ่งเป็นสถานะระยะยาว ไม่ใช่ของค้าง
 * ดู isStaleHold() สำหรับเหตุผลเต็ม
 */
async function expireStaleHolds() {
  if (HOLD_MINUTES <= 0) return;
  const cutoff = new Date(Date.now() - HOLD_MINUTES * 60 * 1000);
  const stale = await prisma.room.findMany({
    where: {
      status: { in: [...HOLD_STATUSES] },
      lastUpdate: { lt: cutoff },
      OR: [
        { customer: { not: "" } },
        { mobile: { not: "" } },
        { bookingId: { not: "" } },
        { lockedBy: { not: null } },
      ],
    },
  });
  if (stale.length === 0) return;
  await prisma.$transaction(async (tx) => {
    for (const r of stale) {
      await tx.room.update({
        where: { id: r.id },
        data: {
          status: "Available",
          customer: "",
          mobile: "",
          bookingId: "",
          bookingTime: null,
          sale: "",
          agency: "",
          quota: "",
          payment: "",
          lockedBy: null,
          lockExpires: null,
          lastUpdate: new Date(),
        },
      });
      const log = await tx.bookingLog.create({
        data: {
          roomId: r.id,
          roomCode: r.room,
          project: r.project,
          fromStatus: r.status,
          toStatus: "Available",
          byUser: "system-expiry",
          payload: { reason: `hold expired after ${HOLD_MINUTES} minutes` },
        },
      });
      await enqueueBookingEvent(tx, buildBookingEvent({ id: `log:${log.id}`, room: r, fromStatus: r.status, toStatus: "Available", reason: "hold_expired", byUser: null }));
    }
  });
  scheduleDelivery();
}

/**
 * GET /api/rooms — รายการห้องทั้งหมด (หน้าสาธารณะใช้ได้)
 * - ไม่ได้ล็อกอิน: ปกปิดชื่อลูกค้า เบอร์โทร Sale Agency Booking ID (SEC-01)
 * - ETag: client ส่ง If-None-Match แล้วข้อมูลไม่เปลี่ยน → 304 ไม่ต้องส่ง 500 KB ทุก 15 วินาที
 */
roomsRouter.get("/api/rooms", requireAuth, async (req: AuthedRequest, res) => {
  try {
    await expireStaleHolds();
  } catch (e) {
    console.warn("expireStaleHolds failed", e);
  }
  const rooms = await prisma.room.findMany({ orderBy: [{ project: "asc" }, { building: "asc" }, { sortOrder: "asc" }, { room: "asc" }] });

  /**
   * แนบรูปกับจำนวนห้องนอนของ "แบบห้อง" มาด้วย
   *
   * รูป: อัปที่แม่แบบแล้วหน้าจองต้องเปลี่ยนตาม — ห้องกับแบบห้องผูกกันด้วยชื่อเท่านั้น
   * (Room.type ↔ RoomType.name) หน้าจองจึงไม่เคยเห็นรูปนั้น ต้องไปตกที่รูปที่ฝังไว้ในโค้ด
   * ส่งเป็นช่องแยก ไม่เขียนทับ ImageUrl ของห้อง เพราะรูปที่ตั้งไว้ที่ห้องต้องชนะเสมอ
   *
   * จำนวนห้องนอน: LOVEIT เปลี่ยนชื่อแบบห้องเป็นชื่อตามแผ่น ("A · TYPE 009") ชื่อจึงไม่มีคำว่า
   * studio/bedroom ให้ตัวกรองกับช่องค้นหาของหน้าจองอ่านอีกต่อไป ต้องส่งตัวเลขมาให้ตรงๆ
   */
  const typeInfo = indexTypeInfo(
    await prisma.roomType.findMany({ select: { imageUrl: true, name: true, bedrooms: true, project: { select: { name: true } } } }),
  );
  const all = rooms.map((r) => {
    const out = toClientRoom(r);
    const info = typeInfoFor(r, typeInfo);
    if (!info) return out;
    return {
      ...out,
      ...(info.imageUrl ? { TypeImageUrl: info.imageUrl } : {}),
      ...(info.bedrooms !== null ? { Bedrooms: info.bedrooms } : {}),
    };
  });
  // ต้องล็อกอินก่อนเสมอ (ไม่มีชุดข้อมูลสาธารณะแล้ว) — เห็นเฉพาะโครงการ/ตึกที่มีสิทธิ์ และเห็นข้อมูลลูกค้าเมื่อมี customer.view
  const data = scopeRooms(all, await scopeOptionsFor(req.user!));
  const body = JSON.stringify({ status: "success", data });
  const etag = `W/"${createHash("sha1").update(body).digest("base64url")}"`;
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "private, no-cache");
  res.setHeader("Vary", "Authorization");
  const inm = req.headers["if-none-match"];
  if (inm && inm.split(",").map((s) => s.trim()).includes(etag)) return res.status(304).end();
  res.type("application/json").send(body);
});

/**
 * ประวัติการเปลี่ยนสถานะห้อง — payload มีชื่อและเบอร์ลูกค้า จึงต้องมีสิทธิ์ดูรายงาน
 * และเห็นเฉพาะโครงการที่ตัวเองมีสิทธิ์ ถ้าไม่มี customer.view ให้ตัด payload ออก
 */
roomsRouter.get("/api/rooms/logs", requireFunction("report.view"), async (req: AuthedRequest, res) => {
  const limit = Math.min(Number(req.query.limit || 200), 1000);
  const user = req.user!;
  const scope = await scopeOptionsFor(user);
  const logs = await prisma.bookingLog.findMany({ orderBy: { createdAt: "desc" }, take: limit });
  const allowedProjects = new Set(
    scopeRooms(
      logs.map((l) => ({ Project: l.project, Building: "", Room: l.roomCode }) as unknown as Parameters<typeof scopeRooms>[0][number]),
      scope,
    ).map((r) => r.Project),
  );
  const data = logs
    .filter((l) => scope.isAdmin || allowedProjects.has(l.project))
    .map((l) => (scope.canSeeCustomer ? l : { ...l, payload: {} }));
  res.json({ status: "success", data });
});

/**
 * POST /api/rooms/update
 * body: { roomId (room code), project?, building?, data: { Status, Customer, Mobile, Sale, Agency, Quota, Payment, BookingID, Note } }
 * - ล็อกห้องกันจองซ้ำ (2 นาที) ผ่าน SELECT ... FOR UPDATE
 * - ตรวจโควตาต่างชาติ 49% (พื้นที่) สำหรับโครงการ LOVEIT
 */
roomsRouter.post("/api/rooms/update", requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const roomCode = String(req.body?.roomId ?? req.body?.Room ?? "").trim().toUpperCase();
  const project = String(req.body?.project ?? req.body?.data?.Project ?? "").trim();
  const building = String(req.body?.building ?? req.body?.data?.Building ?? "").trim().toUpperCase();
  const data = (req.body?.data ?? {}) as Record<string, unknown>;
  if (!roomCode) return res.status(400).json({ error: "roomId required" });

  // สถานะที่สะกดไม่ตรงต้องถูกปฏิเสธ ไม่ใช่ตีความเป็น "Available" ซึ่งล้างข้อมูลลูกค้าทิ้ง
  let nextStatus: string | undefined;
  if (data.Status !== undefined) {
    const parsed = parseStatus(data.Status);
    if (!parsed) return res.status(400).json({ error: `Unknown status "${String(data.Status)}" — must be one of: ${ROOM_STATUSES.join(", ")}` });
    nextStatus = parsed;
  }
  const isBookingAction = !!nextStatus && BOOKING_STATUSES.includes(nextStatus);

  // สิทธิ์: เปลี่ยนสถานะใช้สิทธิ์ตามสถานะเป้าหมาย, แก้ข้อมูลการจองโดยไม่เปลี่ยนสถานะใช้ booking.create
  const needed = nextStatus
    ? STATUS_FUNCTION[nextStatus]
    : BOOKING_FIELDS.some((f) => data[f] !== undefined)
      ? "booking.create"
      : data.Note !== undefined
        ? "room.edit"
        : null;
  if (needed && !(await userHasFunction(user, needed))) {
    return res.status(403).json({ error: `Forbidden - permission '${needed}' required` });
  }
  const scope = await scopeOptionsFor(user);

  let prevStatus = "";
  try {
    const result = await prisma.$transaction(async (tx) => {
      // หา candidate ห้อง (รหัสห้องอาจซ้ำข้ามโครงการ จึงใช้ project/building ช่วยเลือก)
      const candidates = await tx.room.findMany({ where: { room: roomCode } });
      let room = candidates.find((r) => project && r.project.toUpperCase() === project.toUpperCase());
      if (!room && building) room = candidates.find((r) => r.building.toUpperCase() === building);
      if (!room && candidates.length === 1) room = candidates[0];
      if (!room) throw Object.assign(new Error(`Room ${roomCode} not found`), { status: 404 });

      // ล็อกแถวเพื่อกัน race condition
      await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${room.id} FOR UPDATE`;
      const fresh = await tx.room.findUniqueOrThrow({ where: { id: room.id } });
      prevStatus = fresh.status;

      // แก้ได้เฉพาะห้องที่อยู่ในขอบเขตของตัวเอง ไม่งั้นเรียก API ตรงข้ามโครงการได้
      if (scopeRooms([toClientRoom(fresh)], scope).length === 0) {
        throw Object.assign(new Error(`Forbidden - room ${roomCode} is outside your assigned projects`), { status: 403 });
      }

      const now = new Date();
      const lockActive = !!fresh.lockedBy && !!fresh.lockExpires && fresh.lockExpires > now;
      if (isBookingAction && lockActive && fresh.lockedBy !== user.uid) {
        throw Object.assign(new Error("Room is currently being booked by someone else."), { status: 409 });
      }
      if (isBookingAction && fresh.status !== "Available" && !scope.isAdmin && fresh.lockedBy !== user.uid) {
        throw Object.assign(new Error(`Room ${roomCode} is not available (${fresh.status}).`), { status: 409 });
      }

      const quota = data.Quota !== undefined ? String(data.Quota).toUpperCase() : fresh.quota;

      // โควตาต่างชาติ 49% ตามพื้นที่ (เฉพาะโครงการที่คุมโควตา)
      if (isBookingAction && quota === "FQ" && isQuotaControlled(fresh.project, fresh.building)) {
        const projectRooms = await tx.room.findMany({
          where: { project: fresh.project, id: { not: fresh.id } },
          select: { sizeValue: true, status: true, quota: true },
        });
        // กติกากลางเดียวกับหัว Matrix/Dashboard (src/lib/quota): ห้องที่ไม่ว่างทุกสถานะนับเข้าโควตา
        // ห้องที่กำลังจอง (fresh) ใส่ในตัวหารแบบ "ว่าง" แล้วนับเป็น pending FQ ครั้งเดียว — ไม่นับซ้ำแม้ห้องนี้ถูกถือไว้อยู่แล้ว
        const q = computeQuota(
          [...projectRooms.map((r) => ({ Status: r.status, Quota: r.quota, SizeValue: r.sizeValue })), { Status: "Available", Quota: "", SizeValue: fresh.sizeValue }],
          [{ Status: "Available", Quota: "FQ", SizeValue: fresh.sizeValue }],
        );
        const pct = q.fqPercent;
        if (pct > FQ_LIMIT_PERCENT) {
          throw Object.assign(new Error(`Foreign Quota Exceeded (${pct.toFixed(1)}% > ${FQ_LIMIT_PERCENT}%)`), { status: 400 });
        }
      }

      const clear = nextStatus === "Available";
      const str = (k: string, current: string) => (data[k] !== undefined ? String(data[k] ?? "") : current);

      const updated = await tx.room.update({
        where: { id: fresh.id },
        data: {
          status: nextStatus ?? fresh.status,
          customer: clear ? "" : str("Customer", fresh.customer),
          mobile: clear ? "" : str("Mobile", fresh.mobile),
          sale: clear ? "" : str("Sale", fresh.sale),
          agency: clear ? "" : str("Agency", fresh.agency),
          quota: clear ? "" : quota,
          payment: clear ? "" : str("Payment", fresh.payment),
          note: str("Note", fresh.note),
          bookingId: clear ? "" : str("BookingID", fresh.bookingId),
          bookingTime: clear ? null : isBookingAction && !fresh.bookingTime ? now : fresh.bookingTime,
          lockedBy: isBookingAction ? user.uid : null,
          lockExpires: isBookingAction ? new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) : null,
          lastUpdate: now,
          updatedBy: user.name || user.uid,
          version: { increment: 1 },
        },
      });

      const log = await tx.bookingLog.create({
        data: {
          roomId: fresh.id,
          roomCode: fresh.room,
          project: fresh.project,
          fromStatus: fresh.status,
          toStatus: updated.status,
          byUser: user.uid,
          payload: data as Prisma.InputJsonValue,
        },
      });
      if (updated.status !== fresh.status) {
        // แจ้ง Agency Care (คิวใน DB — ส่งหลัง commit); eventId ผูกกับ BookingLog เพื่อให้ replay ไม่ซ้ำ
        await enqueueBookingEvent(tx, buildBookingEvent({ id: `log:${log.id}`, room: updated, previous: fresh, fromStatus: fresh.status, toStatus: updated.status, reason: "booking", byUser: user }));
      }

      // audit รายฟิลด์ (ใช้ร่วมกับหน้า Room Management → View History)
      const audited: [string, string, string][] = (
        [
          ["status", fresh.status, updated.status],
          ["customer", fresh.customer, updated.customer],
          ["mobile", fresh.mobile, updated.mobile],
          ["quota", fresh.quota, updated.quota],
          ["sale", fresh.sale, updated.sale],
          ["agency", fresh.agency, updated.agency],
          ["payment", fresh.payment, updated.payment],
          ["note", fresh.note, updated.note],
          ["bookingId", fresh.bookingId, updated.bookingId],
        ] as [string, string, string][]
      ).filter(([, a, b]) => a !== b);
      if (audited.length) {
        await tx.roomAudit.createMany({
          data: audited.map(([field, oldValue, newValue]) => ({
            roomId: fresh.id, roomCode: fresh.room, project: fresh.project, field, oldValue, newValue,
            userId: user.uid, userName: user.name || user.uid, ip: clientIp(req),
          })),
        });
      }

      return updated;
    });

    scheduleDelivery();
    const statusChanged = prevStatus !== result.status;
    void recordAudit({
      action: statusChanged ? "room.status_change" : "room.update",
      actor: actorOf(user),
      req,
      project: result.project,
      targetType: "room",
      targetId: result.room,
      summary: statusChanged ? `ห้อง ${result.room}: ${prevStatus} → ${result.status}` : `แก้ไขข้อมูลห้อง ${result.room}`,
      meta: { from: prevStatus, to: result.status, quota: result.quota, customer: result.customer, agency: result.agency, sale: result.sale },
    });
    // ห้องที่เพิ่งจอง/ขายไม่ส่งราคากลับให้ผู้ที่ไม่มีสิทธิ์เห็นราคาห้องที่ไม่ว่าง (กติกาเดียวกับ GET /api/rooms)
    res.json({ status: "success", data: scope.canSeeUnavailablePrices === false ? maskClientRoomPrices(toClientRoom(result)) : toClientRoom(result) });
  } catch (e) {
    const err = e as Error & { status?: number };
    res.status(err.status ?? 500).json({ error: err.message || "Failed to update room" });
  }
});

// ---------- Admin: inventory management ----------

const ACTIVE_ORDER: Record<string, number> = { Booked: 4, "Waiting Payment": 3, Pending: 2, Reserved: 1, Available: 0 };

/**
 * รวมชื่อโครงการที่สะกดต่างกันในฐานข้อมูลให้เป็นชื่อเดียว (เช่น "... NO ACTIVE" → ชื่อหลัก)
 * ถ้ารวมแล้วเลขห้องซ้ำกัน จะเก็บแถวที่มีสถานะ "ไปไกลกว่า" (Booked > Waiting Payment > Pending > Available)
 */
/** ชื่อโครงการตามแท็บของแอป — ถ้าชื่อในฐานข้อมูลต่างแค่ตัวพิมพ์ใหญ่/เล็ก ให้ใช้การสะกดนี้ */
const KNOWN_PROJECT_NAMES = ["Project LOVEIT", "Project LUMINA", "MARINA GOLDEN BAY VICTORIA", "OLYMPUS CITY GARDEN", "HARMONIA CITY GARDEN", "CITY GARDEN TOWER"];

/** ฟิลด์ที่เติมจากแถวซ้ำอีกแถวเมื่อแถวที่เก็บไว้ยังว่าง/เป็น 0 */
const FILL_FIELDS = ["size", "sizeValue", "view", "price", "priceTC", "priceFQ", "priceTQ", "type", "quota", "payment", "customer", "mobile", "sale", "agency", "bookingId", "bookingTime", "note", "building", "floor"] as const;

/**
 * รวมชื่อโครงการที่สะกดต่างกัน (NO ACTIVE, ตัวพิมพ์ใหญ่/เล็ก, ช่องว่าง) ให้เป็นชื่อเดียว
 * ห้องที่ซ้ำกันหลังรวมชื่อ: เก็บแถวที่อัปเดตล่าสุด เติมช่องว่างจากอีกแถว และย้ายประวัติ (BookingLog/RoomAudit) มาไว้ที่แถวที่เก็บ
 */
async function normalizeProjectNames() {
  const rooms = await prisma.room.findMany();
  let renamed = 0;
  let merged = 0;
  const byKey = new Map(rooms.map((r) => [`${r.project}::${r.room}`, r]));

  // ชื่อที่ต่างกันแค่ตัวพิมพ์เล็ก-ใหญ่ถือเป็นโครงการเดียวกัน — ใช้ชื่อตามแท็บของแอปถ้ามี ไม่งั้นใช้การสะกดที่พบมากที่สุด
  const spellingCount = new Map<string, Map<string, number>>();
  for (const r of rooms) {
    const { name } = canonicalProjectName(r.project);
    const key = name.toUpperCase();
    const m = spellingCount.get(key) ?? new Map<string, number>();
    m.set(name, (m.get(name) ?? 0) + 1);
    spellingCount.set(key, m);
  }
  const preferredSpelling = new Map<string, string>();
  for (const [key, m] of spellingCount) {
    const known = KNOWN_PROJECT_NAMES.find((n) => n.toUpperCase() === key);
    preferredSpelling.set(key, known ?? [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
  }

  for (const r of rooms) {
    const { name: rawName, inactive } = canonicalProjectName(r.project);
    const name = preferredSpelling.get(rawName.toUpperCase()) ?? rawName;
    if (name === r.project) continue;
    const note = inactive && !r.note.toUpperCase().includes(INACTIVE_NOTE) ? (r.note ? `${r.note} | ${INACTIVE_NOTE}` : INACTIVE_NOTE) : r.note;
    const target = byKey.get(`${name}::${r.room}`);
    if (target && target.id !== r.id) {
      // ห้องซ้ำหลังรวมชื่อ — เก็บแถวที่อัปเดตล่าสุด (สถานะใหม่กว่า) แล้วเติมข้อมูลที่ว่างจากอีกแถว
      const variant = { ...r, project: name, note };
      const keepVariant = variant.lastUpdate.getTime() > target.lastUpdate.getTime();
      const keep = keepVariant ? variant : target;
      const drop = keepVariant ? target : variant;
      const fill: Record<string, unknown> = {};
      for (const f of FILL_FIELDS) {
        const cur = keep[f];
        const other = drop[f];
        const empty = cur === null || cur === undefined || cur === "" || cur === 0;
        const otherHas = !(other === null || other === undefined || other === "" || other === 0);
        if (empty && otherHas) fill[f] = other;
      }
      if (drop.note.toUpperCase().includes(INACTIVE_NOTE) && !keep.note.toUpperCase().includes(INACTIVE_NOTE)) {
        fill.note = keep.note ? `${keep.note} | ${INACTIVE_NOTE}` : INACTIVE_NOTE;
      }
      await prisma.$transaction(async (tx) => {
        // ย้ายประวัติของแถวที่จะลบไปไว้ที่แถวที่เก็บ (ไม่ให้ cascade ลบประวัติ)
        await tx.bookingLog.updateMany({ where: { roomId: drop.id }, data: { roomId: keep.id, project: name } });
        await tx.roomAudit.updateMany({ where: { roomId: drop.id }, data: { roomId: keep.id, project: name } });
        await tx.room.delete({ where: { id: drop.id } });
        await tx.room.update({ where: { id: keep.id }, data: { ...fill, project: name, note: (fill.note as string | undefined) ?? keep.note, version: { increment: 1 } } });
        await tx.roomAudit.create({
          data: { roomId: keep.id, roomCode: keep.room, project: name, field: "project", oldValue: `${drop.project} (merged duplicate)`, newValue: name, userId: "system", userName: "normalize-projects" },
        });
      });
      byKey.set(`${name}::${r.room}`, { ...keep, ...(fill as Partial<typeof keep>), project: name });
      merged++;
    } else {
      await prisma.room.update({ where: { id: r.id }, data: { project: name, note } });
      byKey.set(`${name}::${r.room}`, { ...r, project: name, note });
      renamed++;
    }
    byKey.delete(`${r.project}::${r.room}`);
  }
  return { renamed, merged };
}

roomsRouter.post("/api/admin/rooms/normalize-projects", requireFunction("room.edit"), async (_req, res) => {
  const result = await normalizeProjectNames();
  const projects = await prisma.room.groupBy({ by: ["project"], _count: { _all: true }, orderBy: { project: "asc" } });
  res.json({ status: "success", ...result, projects: projects.map((p) => ({ project: p.project, rooms: p._count._all })) });
});

/**
 * POST /api/admin/rooms/import
 * body: { rooms: [...raw rows (Google Sheet / CSV columns)], mode: "upsert" | "update" | "replace" }
 * upsert = เพิ่ม/อัปเดต, update = อัปเดตเฉพาะห้องที่มีอยู่ (ข้ามห้องที่ไม่พบ), replace = ลบห้องที่ไม่อยู่ในไฟล์ออก (เฉพาะโครงการที่ปรากฏในไฟล์)
 */
roomsRouter.post("/api/admin/rooms/import", requireFunction("room.import_export"), async (req: AuthedRequest, res) => {
  const importer = req.user ? req.user.name || req.user.uid : "import";
  const rows = Array.isArray(req.body?.rooms) ? (req.body.rooms as Record<string, unknown>[]) : null;
  const mode = req.body?.mode === "replace" ? "replace" : req.body?.mode === "update" ? "update" : "upsert";
  if (!rows) return res.status(400).json({ error: "rooms must be an array" });

  // ชื่อโครงการในไฟล์อาจสะกดต่างจากฐานข้อมูล (ตัวพิมพ์ใหญ่/เล็ก) → ใช้การสะกดที่มีอยู่แล้ว ไม่สร้างโครงการซ้ำ
  const existingProjects = await prisma.room.groupBy({ by: ["project"] });
  const projectSpelling = new Map(existingProjects.map((p) => [p.project.trim().toLowerCase(), p.project]));
  // ชื่อตึกให้ตรงกับที่ตั้งไว้ใน Project Management (A / BUILDING A → "Building A")
  const buildingRows = (await prisma.building.findMany({ select: { name: true, code: true, project: { select: { name: true } } } })).map((b) => ({ projectName: b.project.name, name: b.name, code: b.code }));
  const resolveBuilding = buildingResolver(buildingRows);
  // เลขห้องซ้ำข้ามตึกในโครงการเดียวกัน (APOLLO 101 / BARCELON 101) → เติมรหัสตึกนำหน้า ไม่ให้ห้องทับกัน (unique = project + room)
  const disambiguated = disambiguateRoomCodes(
    rows
      .map((row) => {
        const n = normalizeImportRow(row);
        const spelled = projectSpelling.get(n.project.trim().toLowerCase());
        const project = spelled ?? n.project;
        // ไฟล์นำเข้า: ช่องตัวเลขที่ว่างแปลว่าไม่มีข้อมูล ไม่ใช่สั่งให้เป็น 0
        return { ...n, project, building: resolveBuilding(project, n.building), provided: providedFields(row, { blankNumberMeansMissing: true }) };
      })
      .filter((r) => r.room),
    buildingRows,
  );
  const normalized = disambiguated.rows;
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let skipped = 0;

  await prisma.$transaction(
    async (tx) => {
      const seen = new Set<string>();
      let order = 0;
      for (const r of normalized) {
        const key = `${r.project}::${r.room}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const existing = await tx.room.findUnique({ where: { project_room: { project: r.project, room: r.room } } });
        const { provided, ...rest } = r;
        const base = { ...rest, sortOrder: order++ };
        if (existing) {
          // อัปเดตเฉพาะคอลัมน์ที่มีในไฟล์ — ไม่ทับสถานะ/ข้อมูลลูกค้าที่ระบบบันทึกไว้ ถ้าไฟล์ไม่ได้ระบุ
          // ตึก/ชั้นอัปเดตเมื่อไฟล์ระบุคอลัมน์นั้น หรือระบบถอดจากรหัสห้องได้ (ไม่ล้างค่าเดิมเป็นค่าว่าง)
          const always = ["project", "room", "sortOrder", "lastUpdate"];
          if (base.building) always.push("building");
          if (base.floor) always.push("floor");
          const data = { ...pickProvided(base, provided, always), updatedBy: importer, version: { increment: 1 } };
          await tx.room.update({ where: { id: existing.id }, data });
          updated++;
        } else if (mode === "update") {
          skipped++; // update-only: ไม่สร้างห้องใหม่จากไฟล์
        } else {
          await tx.room.create({ data: { ...base, updatedBy: importer } });
          created++;
        }
      }
      if (mode === "replace") {
        const projects = [...new Set(normalized.map((r) => r.project))];
        const keep = normalized.map((r) => r.room);
        const removed = await tx.room.deleteMany({ where: { project: { in: projects }, room: { notIn: keep } } });
        deleted = removed.count;
      }
    },
    { timeout: 120000 },
  );

  const normalizedNames = await normalizeProjectNames();
  void recordAudit({
    action: "room.import",
    actor: actorOf(req.user),
    req,
    targetType: "project",
    targetId: [...new Set(normalized.map((r) => r.project))].slice(0, 10).join(", "),
    summary: `Import ห้อง (${mode}): สร้าง ${created}, แก้ ${updated}, ลบ ${deleted}, ข้าม ${skipped}`,
    meta: { mode, created, updated, deleted, skipped, total: normalized.length },
  });
  res.json({ status: "success", created, updated, deleted, skipped, prefixed: disambiguated.renamed.length, prefixes: disambiguated.prefixes, total: normalized.length, ...normalizedNames });
});

/**
 * ตามไปแก้เลขห้องบนแปลนชั้นให้ด้วยเมื่อเปลี่ยนเลขห้อง
 *
 * กรอบห้องบนแปลนผูกกับ **เลขห้องเป็นข้อความ** ไม่ใช่ id ของห้อง ถ้าไม่ตามไปแก้
 * กรอบจะชี้ไปเลขที่ไม่มีอยู่จริง แล้วหน้าจองวาดเป็นสีเทา "Unassigned" เงียบๆ
 *
 * เลขห้องไม่ซ้ำกันภายในโครงการเดียว (unique [project, room]) จึงกวาดทุกแปลนของโครงการนั้นได้เลย
 * ไม่ต้องไล่หาว่าอยู่ตึกไหนชั้นไหน และเขียนทับเฉพาะแปลนที่มีเลขห้องนั้นอยู่จริง
 */
async function syncPlanShapesAfterRename(
  db: Pick<typeof prisma, "project" | "floorPlan">,
  projectName: string,
  mapping: Map<string, string>,
): Promise<number> {
  if (!mapping.size) return 0;
  const p = await db.project.findFirst({ where: { name: { equals: projectName, mode: "insensitive" } }, select: { id: true } });
  if (!p) return 0;
  const plans = await db.floorPlan.findMany({ where: { projectId: p.id }, select: { id: true, shapes: true } });
  let changed = 0;
  for (const plan of plans) {
    const next = renameRoomsInShapes((plan.shapes as unknown as PlanShape[]) ?? [], mapping);
    if (!next) continue;
    await db.floorPlan.update({ where: { id: plan.id }, data: { shapes: next as unknown as Prisma.InputJsonValue } });
    changed++;
  }
  return changed;
}

roomsRouter.put("/api/admin/rooms/:id", requireAdmin, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const existing = await prisma.room.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Room not found" });
  // ฟิลด์ที่ไม่ได้ส่งมาให้คงค่าเดิม (ส่งเฉพาะที่แก้ได้)
  const merged: Record<string, unknown> = {
    Project: existing.project, Building: existing.building, Floor: existing.floor, Room: existing.room,
    ...body,
  };
  const n = normalizeImportRow(merged);
  const provided = providedFields(body);
  const data = pickProvided(
    {
      project: n.project, building: n.building, floor: n.floor, room: n.room,
      status: n.status, size: n.size, sizeValue: n.sizeValue, view: n.view,
      price: n.price, priceTC: n.priceTC, priceFQ: n.priceFQ, priceTQ: n.priceTQ,
      type: n.type, quota: n.quota, payment: n.payment, customer: n.customer, mobile: n.mobile,
      sale: n.sale, agency: n.agency, note: n.note, bookingId: n.bookingId,
    },
    provided,
    ["project", "building", "floor", "room"],
  );
  try {
    const room = await prisma.room.update({ where: { id }, data });
    void recordAudit({
      action: "room.update",
      actor: actorOf(req.user),
      req,
      project: room.project,
      targetType: "room",
      targetId: room.room,
      summary: `แก้ไขห้อง ${room.room} (Admin): ${Object.keys(data).join(", ")}`,
      meta: { fields: Object.keys(data), statusFrom: existing.status, statusTo: room.status },
    });
    // เปลี่ยนเลขห้องแล้วต้องตามไปแก้กรอบบนแปลนด้วย ไม่งั้นกรอบจะหลุดจากห้องเงียบๆ
    const plansFixed = room.room !== existing.room
      ? await syncPlanShapesAfterRename(prisma, room.project, new Map([[existing.room.trim().toUpperCase(), room.room]]))
      : 0;
    res.json({ status: "success", data: { id: room.id, ...toClientRoom(room) }, plansFixed });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : "Update failed" });
  }
});

roomsRouter.delete("/api/admin/rooms/:id", requireFunction("room.delete"), async (req: AuthedRequest, res) => {
  try {
    const room = await prisma.room.delete({ where: { id: String(req.params.id) } });
    console.log(`[rooms] deleted ${room.project} ${room.room} by ${req.user?.uid}`);
    void recordAudit({ action: "room.delete", actor: actorOf(req.user), req, project: room.project, targetType: "room", targetId: room.room, summary: `ลบห้อง ${room.room}`, meta: { status: room.status } });
    res.json({ status: "success" });
  } catch {
    res.status(404).json({ error: "Room not found" });
  }
});

/**
 * DELETE /api/admin/rooms/project/:name — ลบห้องทั้งหมดของโครงการ (ก่อนนำเข้าใหม่ทั้งชุด)
 * ครอบคลุมทุกการสะกดที่ canonicalise เป็นชื่อเดียวกัน (เช่น MARINA GOLDEN BAY และ MARINA GOLDEN BAY VICTORIA)
 * body: { confirm: "<ชื่อโครงการ>" } ต้องตรงกับชื่อ (ไม่สนตัวพิมพ์) เพื่อกันกดพลาด — ประวัติ BookingLog/RoomAudit ของห้องเหล่านั้นถูกลบตาม (cascade)
 */
roomsRouter.delete("/api/admin/rooms/project/:name", requireAdmin, requireFunction("room.delete"), async (req: AuthedRequest, res) => {
  const target = canonicalProjectName(req.params.name).name;
  const confirm = String(req.body?.confirm ?? "").trim();
  if (!target) return res.status(400).json({ error: "project name required" });
  if (canonicalProjectName(confirm).name.toUpperCase() !== target.toUpperCase()) {
    return res.status(400).json({ error: `Type the project name "${target}" in confirm to delete all of its rooms` });
  }
  const groups = await prisma.room.groupBy({ by: ["project"], _count: { _all: true } });
  const names = groups.filter((g) => canonicalProjectName(g.project).name.toUpperCase() === target.toUpperCase()).map((g) => g.project);
  if (names.length === 0) return res.status(404).json({ error: "Project not found" });
  const result = await prisma.room.deleteMany({ where: { project: { in: names } } });
  console.log(JSON.stringify({ severity: "WARNING", message: `[rooms] deleted ALL ${result.count} rooms of ${names.join(" / ")} by ${req.user?.uid}` }));
  void recordAudit({ action: "room.delete", actor: actorOf(req.user), req, project: names.join(" / "), targetType: "project", targetId: target, summary: `ลบห้องทั้งโครงการ ${target} (${result.count} ห้อง)`, meta: { deleted: result.count, projects: names } });
  res.json({ status: "success", deleted: result.count, projects: names });
});

/**
 * POST /api/admin/rooms/renumber — ย่อรหัสห้องให้สั้นลง (APOLLO323 → A323)
 * body: { project, prefixes?: { APOLLO: "A" }, dryRun?: true, confirm?: "<ชื่อโครงการ>" }
 * dryRun (ค่าเริ่มต้น) = แสดงรายการที่จะเปลี่ยนอย่างเดียว; เขียนจริงต้อง dryRun:false + confirm ตรงชื่อโครงการ
 * อัปเดตรหัสอาคารใน Project Management ให้ตรงกันด้วย เพื่อให้การนำเข้าครั้งต่อไปใช้รหัสสั้น
 */
roomsRouter.post("/api/admin/rooms/renumber", requireFunction("room.edit"), async (req: AuthedRequest, res) => {
  const project = String(req.body?.project ?? "").trim();
  if (!project) return res.status(400).json({ error: "project required" });
  const prefixes = (req.body?.prefixes && typeof req.body.prefixes === "object" ? req.body.prefixes : {}) as Record<string, string>;
  const dryRun = req.body?.dryRun !== false;
  const rooms = await prisma.room.findMany({ where: { project: { equals: project, mode: "insensitive" } }, select: { id: true, project: true, building: true, room: true } });
  if (!rooms.length) return res.status(404).json({ error: `No rooms found for project "${project}"` });

  let plan;
  try {
    plan = planShortRoomCodes(rooms, prefixes);
  } catch (e) {
    return res.status(400).json({ error: (e as Error).message });
  }
  const summary = { project: rooms[0].project, rooms: rooms.length, rename: plan.renames.length, unchanged: plan.unchanged, conflicts: plan.conflicts.length, prefixes: plan.prefixes };

  if (dryRun) return res.json({ status: "success", dryRun: true, ...summary, renames: plan.renames.slice(0, 2000), conflictList: plan.conflicts.slice(0, 200) });
  if (String(req.body?.confirm ?? "").trim().toLowerCase() !== rooms[0].project.trim().toLowerCase()) {
    return res.status(400).json({ error: `confirm must equal the project name ("${rooms[0].project}")` });
  }
  if (plan.conflicts.length) return res.status(409).json({ error: "Refusing to renumber while codes would collide", conflicts: plan.conflicts.slice(0, 200) });
  if (!plan.renames.length) return res.json({ status: "success", renamed: 0, ...summary });

  const user = req.user!;
  await prisma.$transaction(async (tx) => {
    // เปลี่ยนเป็นรหัสชั่วคราวก่อน กันชนกับรหัสเดิมของห้องอื่นระหว่างทาง
    for (const r of plan.renames) await tx.room.update({ where: { id: r.id! }, data: { room: `~tmp~${r.id}` } });
    for (const r of plan.renames) {
      await tx.room.update({ where: { id: r.id! }, data: { room: r.to, updatedBy: user.name || user.uid, version: { increment: 1 } } });
      await tx.roomAudit.create({ data: { roomId: r.id!, roomCode: r.to, project: rooms[0].project, field: "room", oldValue: r.from, newValue: r.to, userId: user.uid, userName: user.name || user.uid, ip: clientIp(req) } });
    }
    // รหัสอาคารใน Project Management ต้องตรงกัน ไม่งั้นการนำเข้าครั้งหน้าจะกลับไปใช้รหัสยาว
    const p = await tx.project.findFirst({ where: { name: { equals: rooms[0].project, mode: "insensitive" } }, select: { id: true } });
    if (p) for (const [name, code] of Object.entries(plan.prefixes)) {
      await tx.building.updateMany({ where: { projectId: p.id, name: { equals: name, mode: "insensitive" } }, data: { code } });
    }
  }, { timeout: 120_000 });

  // กรอบห้องบนแปลนผูกกับเลขห้องเป็นข้อความ ต้องตามไปแก้ให้ครบ ไม่งั้นแปลนทั้งโครงการหลุดหมดหลังเปลี่ยนเลข
  const plansFixed = await syncPlanShapesAfterRename(
    prisma,
    rooms[0].project,
    new Map(plan.renames.map((r) => [String(r.from).trim().toUpperCase(), r.to])),
  );

  console.log(JSON.stringify({ severity: "NOTICE", message: `[rooms] renumbered ${plan.renames.length} rooms of ${rooms[0].project} by ${user.uid} (${plansFixed} floor plans updated)` }));
  void recordAudit({ action: "room.update", actor: actorOf(user), req, project: rooms[0].project, targetType: "project", targetId: rooms[0].project, summary: `เปลี่ยนรหัสห้อง ${plan.renames.length} ห้อง`, meta: { renamed: plan.renames.length, plansFixed } });
  res.json({ status: "success", renamed: plan.renames.length, plansFixed, ...summary });
});

roomsRouter.get("/api/admin/rooms", requireFunction("room.view"), async (_req, res) => {
  const rooms = await prisma.room.findMany({ orderBy: [{ project: "asc" }, { building: "asc" }, { sortOrder: "asc" }, { room: "asc" }] });
  res.json({ status: "success", data: rooms.map((r) => ({ id: r.id, ...toClientRoom(r) })) });
});
