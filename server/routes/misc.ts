import { Router, type Request } from "express";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { readToken, getBearer, optionalAuth, requireAdmin, requireAuth, requireFunction, requireFunctionWhenLoggedIn, type AuthedRequest } from "../auth";
import { clientIp, forwardedChain, secretIpLimiter } from "../lib/rateLimit";
import { isDataUri, persistImages, storageBucketName, storageEnabled } from "../lib/storage";
import { planImages } from "../lib/planImages";

export const miscRouter = Router();

// ---------- คิวหน้าจอ TV ----------

/**
 * รหัสจอคิว — ใน production ต้องตั้งผ่าน env เท่านั้น
 * เดิมมีค่าสำรอง "qq" ฝังไว้ ซึ่งถ้า --set-secrets ตกหล่น ระบบจะเปิดให้ใครก็ได้สร้าง/ลบคิวด้วยรหัสที่รู้กันทั่ว
 * ตอนนี้ถ้าไม่ได้ตั้งใน production จะปล่อยค่าว่าง แล้ว queueAuthorized() ปฏิเสธทุกคำขอ (fail closed)
 * dev ยังใช้ "qq" ได้เพื่อความสะดวก
 */
const QUEUE_PASSWORD = process.env.QUEUE_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "qq");
if (process.env.NODE_ENV === "production" && !process.env.QUEUE_PASSWORD) {
  console.error('[queue] QUEUE_PASSWORD ไม่ได้ตั้งค่าใน production — ระบบคิวถูกปิดจนกว่าจะตั้งค่าใน Cloud Run');
}

/** เทียบแบบ timing-safe เพื่อไม่ให้เดารหัสทีละตัวอักษรจากเวลาตอบกลับ */
function sameSecret(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** ตรวจรหัสจอคิว — แยกจาก request เพื่อเขียนเทสได้ รหัสเซิร์ฟเวอร์ว่าง = ปฏิเสธเสมอ (fail closed) */
export function queueKeyMatches(suppliedKey: string, serverSecret: string): boolean {
  if (!serverSecret) return false; // ไม่ได้ตั้งรหัส = ปิดระบบคิว ไม่ใช่เปิดให้รหัสว่างผ่าน
  return sameSecret(suppliedKey, serverSecret);
}

function queueAuthorized(req: { headers: Record<string, unknown>; body?: { password?: unknown } }): boolean {
  const key = String(req.headers["x-queue-key"] ?? req.body?.password ?? "");
  return queueKeyMatches(key, QUEUE_PASSWORD);
}

/** อ่านคิวได้เมื่อมีรหัสคิว (จอ TV) หรือล็อกอินอยู่ — ไม่เปิดสาธารณะ */
function queueReadable(req: Request): boolean {
  return queueAuthorized(req) || !!readToken(getBearer(req));
}

miscRouter.post("/api/queue/auth", secretIpLimiter.guard(clientIp), (req, res) => {
  if (!queueAuthorized(req)) {
    secretIpLimiter.hit(clientIp(req));
    return res.status(401).json({ ok: false });
  }
  res.json({ ok: true });
});

miscRouter.get("/api/queue", async (req, res) => {
  if (!queueReadable(req)) return res.status(401).json({ error: "Unauthorized" });
  const rows = await prisma.queueCall.findMany({ orderBy: { time: "desc" }, take: 5 });
  res.json({ status: "success", data: rows.map((r) => ({ id: r.id, queue: r.queue, counter: r.counter, time: r.time.getTime() })) });
});

miscRouter.post("/api/queue", secretIpLimiter.guard(clientIp), async (req, res) => {
  if (!queueAuthorized(req)) { secretIpLimiter.hit(clientIp(req)); return res.status(401).json({ error: "Unauthorized" }); }
  const queue = String(req.body?.queue ?? "").trim();
  const counter = Number(req.body?.counter ?? 1);
  if (!queue) return res.status(400).json({ error: "queue required" });
  const row = await prisma.queueCall.create({ data: { queue, counter: isNaN(counter) ? 1 : counter } });
  res.status(201).json({ status: "success", data: { id: row.id, queue: row.queue, counter: row.counter, time: row.time.getTime() } });
});

miscRouter.delete("/api/queue", secretIpLimiter.guard(clientIp), async (req, res) => {
  if (!queueAuthorized(req)) { secretIpLimiter.hit(clientIp(req)); return res.status(401).json({ error: "Unauthorized" }); }
  await prisma.queueCall.deleteMany({});
  res.json({ status: "success" });
});

// ---------- รายละเอียด/รูปเพิ่มเติมของห้อง ----------

/**
 * รายละเอียดและรูปห้อง
 * หน้าขายสาธารณะ (ยังไม่ล็อกอิน) ใช้ข้อมูลนี้อยู่ จึงยังเปิดให้ผู้เยี่ยมชมเรียกได้เหมือนเดิม
 * แต่ผู้ใช้ที่ล็อกอินและถูกจำกัดสิทธิ์ต้องมี inventory.unit_detail
 * หมายเหตุ: key เดาได้ (โครงการ_ตึก_ห้อง) ถ้าต้องการปิดจากคนนอกด้วยต้องเปลี่ยนเป็น requireFunction
 */
/**
 * GET /api/room-type-images
 * รูปแปลน/แบบห้องที่เลือกได้ในหน้า Edit Room — รวมสองแหล่ง
 *   plans:     ไฟล์ที่ติดมากับเว็บ (public/T, /OLYMPUS, /MARINA, …) อ่านจากดิสก์ ไม่ต้องแก้โค้ดเวลาเพิ่มรูป
 *   roomTypes: รูปของแบบห้องที่ตั้งไว้ใน Project Management (RoomType.imageUrl)
 * อ่านอย่างเดียว ต้องล็อกอิน — เป็นรายชื่อไฟล์ static ที่โหลดตรงได้อยู่แล้ว จึงไม่ต้องมีสิทธิ์พิเศษ
 */
miscRouter.get("/api/room-type-images", requireAuth, async (req: AuthedRequest, res) => {
  const project = String(req.query.project ?? "").trim();
  const types = await prisma.roomType.findMany({
    where: { imageUrl: { not: "" }, ...(project ? { project: { name: { equals: project, mode: "insensitive" } } } : {}) },
    select: { name: true, imageUrl: true, sqm: true, project: { select: { name: true } } },
    orderBy: [{ project: { name: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
  });
  res.json({
    status: "success",
    data: {
      plans: planImages(),
      roomTypes: types.map((t) => ({ project: t.project.name, name: t.name, sqm: t.sqm, imageUrl: t.imageUrl })),
    },
  });
});

miscRouter.get("/api/room-details/:key", requireFunctionWhenLoggedIn("inventory.unit_detail"), async (req, res) => {
  const row = await prisma.roomDetail.findUnique({ where: { key: String(req.params.key) } });
  res.json({ status: "success", data: row ? { description: row.description, images: row.images, updatedAt: row.updatedAt.toISOString() } : null });
});

/**
 * PUT /api/room-details/:key — บันทึกคำอธิบาย + รูป
 * ถ้าตั้ง GCS_BUCKET รูปที่ส่งมาเป็น base64 จะถูกอัปโหลดขึ้น Cloud Storage แล้วเก็บเป็น URL (DB ไม่บวม, โหลดผ่าน CDN)
 */
miscRouter.put("/api/room-details/:key", requireFunction("room.images"), async (req, res) => {
  const description = String(req.body?.description ?? "");
  const raw = Array.isArray(req.body?.images) ? (req.body.images as unknown[]).map(String).slice(0, 40) : [];
  const tooBig = raw.find((i) => i.length > 6_000_000);
  if (tooBig) return res.status(413).json({ error: "Image too large (max ~4MB each)" });
  const bad = raw.find((i) => !isDataUri(i) && !/^https?:\/\/|^\//.test(i));
  if (bad) return res.status(400).json({ error: "Images must be image data URIs or URLs" });
  const key = String(req.params.key);
  let images = raw;
  try {
    images = (await persistImages(key, raw)).images;
  } catch (e) {
    console.error("[storage] upload failed, keeping inline images:", (e as Error).message);
  }
  const row = await prisma.roomDetail.upsert({
    where: { key },
    update: { description, images: images as Prisma.InputJsonValue },
    create: { key, description, images: images as Prisma.InputJsonValue },
  });
  res.json({ status: "success", data: { description: row.description, images: row.images, updatedAt: row.updatedAt.toISOString() } });
});

/**
 * POST /api/admin/room-details/migrate-images — ย้ายรูป base64 ที่ค้างใน DB ทั้งหมดขึ้น Cloud Storage (รันครั้งเดียวหลังตั้ง GCS_BUCKET)
 * ปลอดภัยที่จะรันซ้ำ: แถวที่เป็น URL อยู่แล้วจะถูกข้าม
 */
miscRouter.post("/api/admin/room-details/migrate-images", requireAdmin, async (_req, res) => {
  if (!storageEnabled()) return res.status(400).json({ error: "GCS_BUCKET is not configured" });
  const rows = await prisma.roomDetail.findMany();
  let migratedRows = 0;
  let uploaded = 0;
  const failed: string[] = [];
  for (const row of rows) {
    const images = Array.isArray(row.images) ? (row.images as unknown[]).map(String) : [];
    if (!images.some(isDataUri)) continue;
    try {
      const result = await persistImages(row.key, images);
      await prisma.roomDetail.update({ where: { key: row.key }, data: { images: result.images as Prisma.InputJsonValue } });
      migratedRows++;
      uploaded += result.uploaded;
    } catch (e) {
      failed.push(`${row.key}: ${(e as Error).message}`);
    }
  }
  res.json({ status: failed.length ? "partial" : "success", bucket: storageBucketName(), total: rows.length, migratedRows, uploaded, failed });
});

miscRouter.get("/api/admin/storage/status", requireAdmin, async (_req, res) => {
  const rows = await prisma.roomDetail.findMany({ select: { key: true, images: true } });
  let inlineImages = 0;
  let inlineBytes = 0;
  let urlImages = 0;
  for (const row of rows) {
    for (const img of Array.isArray(row.images) ? (row.images as unknown[]).map(String) : []) {
      if (isDataUri(img)) { inlineImages++; inlineBytes += img.length; } else urlImages++;
    }
  }
  res.json({ enabled: storageEnabled(), bucket: storageBucketName() || null, roomDetails: rows.length, inlineImages, inlineMB: Math.round(inlineBytes / 1048576 * 10) / 10, urlImages });
});

/**
 * ตรวจว่าควรตั้ง TRUST_PROXY_HOPS เป็นเท่าไหร่ — ต้องดูจากระบบจริงเท่านั้น
 * เปิดหน้านี้ด้วยบัญชี Admin แล้วดูว่า X-Forwarded-For มีกี่รายการ และรายการไหนคือ IP จริงของคุณ
 * นับจากขวา: รายการขวาสุด = hops 1, ถัดไปทางซ้าย = hops 2
 */
miscRouter.get("/api/admin/diagnostics/client-ip", requireAdmin, (req, res) => {
  const chain = forwardedChain(req);
  res.json({
    xForwardedFor: String(req.headers["x-forwarded-for"] ?? ""),
    chain,
    reqIp: req.ip,
    socketRemoteAddress: req.socket?.remoteAddress ?? null,
    currentTrustProxyHops: process.env.TRUST_PROXY_HOPS ?? null,
    resolvedClientIp: clientIp(req),
    hopCandidates: chain.map((ip, i) => ({ hopsFromRight: chain.length - i, ip })),
    note: "ตั้ง TRUST_PROXY_HOPS ให้ตรงกับ hopsFromRight ของ IP จริงของคุณ",
  });
});

// ---------- LINE Messaging ----------

/**
 * แจ้งเตือน LINE — ใช้ token ของบริษัท จึงจำกัดสิทธิ์ให้ตรงกับที่เรียกใช้จริง
 * (ฝั่ง client เรียกจากขั้นตอนอนุมัติใบเสนอราคาเท่านั้น — services/quotationApproval.ts)
 */
miscRouter.post("/api/line-notify", requireFunction("quotation.approve"), async (req, res) => {
  const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
  const targetUserId = process.env.LINE_TARGET_USER_ID || "";
  if (!channelAccessToken || !targetUserId) {
    console.log("[LINE] not configured — message skipped:", JSON.stringify(req.body).slice(0, 200));
    return res.json({ status: "skipped", message: "LINE not configured" });
  }
  try {
    const response = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelAccessToken}` },
      body: JSON.stringify({ to: targetUserId, messages: [req.body] }),
    });
    if (!response.ok) {
      console.error(`[LINE] push failed ${response.status}: ${(await response.text()).slice(0, 500)}`);
      return res.status(response.status).json({ status: "error", message: "Failed to send LINE notification" });
    }
    res.json({ status: "success", message: "LINE notification sent successfully" });
  } catch (error) {
    console.error("Error sending LINE notification:", error);
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
});

// ---------- Allkons API proxy (Mango Data view) ----------

/**
 * Proxy ไป Allkons (หน้า Mango Data) — ใช้ ALLKONS_API_KEY ของเซิร์ฟเวอร์
 *
 * เดิมผู้ใช้ที่ล็อกอินคนใดก็ได้ยิง endpoint ใดก็ได้ด้วย method ใดก็ได้ผ่านคีย์ของบริษัท
 * ตอนนี้ต้องมีสิทธิ์ดูรายงาน และอ่านได้อย่างเดียว (หน้า Mango Data เป็นหน้าอ่าน)
 */
miscRouter.use("/api/allkons", requireFunction("report.view"), async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).json({ error: "Allkons proxy is read-only" });
  const base = process.env.ALLKONS_API_BASE || "https://openapi-sit.allkons.com/open-api-sv/api/adapter";
  const targetUrl = base + req.url;
  try {
    const options: RequestInit = {
      method: req.method,
      headers: { "Content-Type": "application/json", Accept: "application/json", apikey: process.env.ALLKONS_API_KEY || "" },
    };
    const response = await fetch(targetUrl, options);
    const text = await response.text();
    if (!response.ok) {
      // ไม่ส่งเนื้อหา error ของปลายทางกลับ อาจมีรายละเอียดภายในของระบบนั้น
      console.error(`[Allkons Proxy] ${response.status} ${targetUrl}: ${text.slice(0, 500)}`);
      return res.status(response.status).json({ error: `Allkons request failed (${response.status})` });
    }
    res.status(response.status).send(text);
  } catch (error) {
    console.error("[Allkons Proxy Error]:", error);
    res.status(500).json({ error: "Proxy error" });
  }
});

/** health check ของระบบภายนอก — ไม่บอกชื่อ/เวอร์ชันระบบกับคนที่ยังไม่ได้ล็อกอิน */
miscRouter.get("/api/external/info", optionalAuth, (req: AuthedRequest, res) => {
  if (!req.user) return res.json({ status: "active" });
  res.json({ system: "CHAITHANIN BOOKING SYSTEM", version: "2.0", status: "active" });
});
