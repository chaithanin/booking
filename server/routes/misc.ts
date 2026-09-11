import { Router, type Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { readToken, getBearer, requireAdmin, requireAuth, requireFunction } from "../auth";
import { clientIp, secretIpLimiter } from "../lib/rateLimit";
import { isDataUri, persistImages, storageBucketName, storageEnabled } from "../lib/storage";

export const miscRouter = Router();

// ---------- คิวหน้าจอ TV ----------

const QUEUE_PASSWORD = process.env.QUEUE_PASSWORD || "qq";

function queueAuthorized(req: { headers: Record<string, unknown>; body?: { password?: unknown } }): boolean {
  const key = String(req.headers["x-queue-key"] ?? req.body?.password ?? "");
  return key === QUEUE_PASSWORD;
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

miscRouter.post("/api/queue", async (req, res) => {
  if (!queueAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
  const queue = String(req.body?.queue ?? "").trim();
  const counter = Number(req.body?.counter ?? 1);
  if (!queue) return res.status(400).json({ error: "queue required" });
  const row = await prisma.queueCall.create({ data: { queue, counter: isNaN(counter) ? 1 : counter } });
  res.status(201).json({ status: "success", data: { id: row.id, queue: row.queue, counter: row.counter, time: row.time.getTime() } });
});

miscRouter.delete("/api/queue", async (req, res) => {
  if (!queueAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
  await prisma.queueCall.deleteMany({});
  res.json({ status: "success" });
});

// ---------- รายละเอียด/รูปเพิ่มเติมของห้อง ----------

miscRouter.get("/api/room-details/:key", async (req, res) => {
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

// ---------- LINE Messaging ----------

miscRouter.post("/api/line-notify", requireAuth, async (req, res) => {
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
      const errData = await response.text();
      return res.status(response.status).json({ status: "error", message: "Failed to send LINE notification", error: errData });
    }
    res.json({ status: "success", message: "LINE notification sent successfully" });
  } catch (error) {
    console.error("Error sending LINE notification:", error);
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
});

// ---------- Allkons API proxy (Mango Data view) ----------

miscRouter.use("/api/allkons", requireAuth, async (req, res) => {
  const base = process.env.ALLKONS_API_BASE || "https://openapi-sit.allkons.com/open-api-sv/api/adapter";
  const targetUrl = base + req.url;
  try {
    const options: RequestInit = {
      method: req.method,
      headers: { "Content-Type": "application/json", Accept: "application/json", apikey: process.env.ALLKONS_API_KEY || "" },
    };
    if (req.method !== "GET" && req.method !== "HEAD" && req.body && Object.keys(req.body).length > 0) {
      options.body = JSON.stringify(req.body);
    }
    const response = await fetch(targetUrl, options);
    res.status(response.status).send(await response.text());
  } catch (error) {
    console.error("[Allkons Proxy Error]:", error);
    res.status(500).json({ error: "Proxy error" });
  }
});

miscRouter.get("/api/external/info", (_req, res) => {
  res.json({ system: "CHAITHANIN BOOKING SYSTEM", version: "2.0", status: "active" });
});
