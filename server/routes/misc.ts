import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { requireAdmin, requireAuth } from "../auth";

export const miscRouter = Router();

// ---------- คิวหน้าจอ TV ----------

const QUEUE_PASSWORD = process.env.QUEUE_PASSWORD || "qq";

function queueAuthorized(req: { headers: Record<string, unknown>; body?: { password?: unknown } }): boolean {
  const key = String(req.headers["x-queue-key"] ?? req.body?.password ?? "");
  return key === QUEUE_PASSWORD;
}

miscRouter.post("/api/queue/auth", (req, res) => {
  if (!queueAuthorized(req)) return res.status(401).json({ ok: false });
  res.json({ ok: true });
});

miscRouter.get("/api/queue", async (_req, res) => {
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

miscRouter.put("/api/room-details/:key", requireAdmin, async (req, res) => {
  const description = String(req.body?.description ?? "");
  const images = Array.isArray(req.body?.images) ? (req.body.images as unknown[]).map(String).slice(0, 40) : [];
  const tooBig = images.find((i) => i.length > 6_000_000);
  if (tooBig) return res.status(413).json({ error: "Image too large (max ~4MB each)" });
  const key = String(req.params.key);
  const row = await prisma.roomDetail.upsert({
    where: { key },
    update: { description, images: images as Prisma.InputJsonValue },
    create: { key, description, images: images as Prisma.InputJsonValue },
  });
  res.json({ status: "success", data: { description: row.description, images: row.images, updatedAt: row.updatedAt.toISOString() } });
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
