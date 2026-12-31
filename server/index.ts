import "dotenv/config";
import express from "express";
import path from "node:path";
import { prisma } from "./db";
import { blockReadOnlyWrites, enforceSingleDevice, requirePasswordChange, getBearer, jwtSecret, readToken } from "./auth";
import { blockSuspendedAccounts } from "./lib/suspension";
import { authRouter } from "./routes/auth";
import { roomsRouter } from "./routes/rooms";
import { roomAdminRouter } from "./routes/roomAdmin";
import { usersRouter } from "./routes/users";
import { agencyRouter } from "./routes/agency";
import { quotationsRouter } from "./routes/quotations";
import { salesSupportRouter } from "./routes/salesSupport";
import { miscRouter } from "./routes/misc";
import { errorHandler, requestLogger } from "./lib/logging";
import { localizeResponses } from "./lib/lang";
import { isLargeBodyPath, securityHeaders } from "./lib/securityHeaders";
import { clientIp, publicApiLimiter } from "./lib/rateLimit";
import { webhooksRouter } from "./routes/webhooks";
import { projectsRouter } from "./routes/projects";
import { integrationRouter } from "./routes/integration";
import { ssoRouter } from "./routes/sso";
import { activityRouter } from "./routes/activity";
import { auditRouter } from "./routes/audit";
import { AGENCY_CARE_DECISIONS_PATH, discountDecisionsRouter } from "./routes/discountDecisions";
import { startWebhookWorker, stopWebhookWorker } from "./lib/webhooks";

process.on("uncaughtException", (err) => console.error("Uncaught Exception:", err));
process.on("unhandledRejection", (reason) => console.error("Unhandled Rejection:", reason));

async function startServer() {
  jwtSecret(); // fail fast in production when SESSION_SECRET is missing

  const app = express();
  const PORT = parseInt(process.env.PORT || "3000", 10);
  const isProduction = process.env.NODE_ENV === "production";

  app.disable("x-powered-by");
  app.set("trust proxy", true); // Cloud Run อยู่หลัง load balancer — ให้ req.ip เป็น IP ผู้ใช้จริง (ใช้ใน audit log)
  app.use(securityHeaders(isProduction));

  // ขนาด body: เดิม 25mb ทุกเส้นทางรวมที่คนนอกยิงได้ ซึ่งกินหน่วยความจำของ instance 512Mi ได้ง่าย
  // เส้นทางที่รับไฟล์จริง (รูปโครงการ/แปลน/นำเข้าห้อง) อยู่ใต้ /api/admin ทั้งหมดและต้องมีสิทธิ์อยู่แล้ว
  // จึงให้ /api/admin กับหน้ารูปห้องใช้เพดานเดิม ที่เหลือใช้เพดานเล็ก
  const largeJson = express.json({ limit: "25mb" });
  const smallJson = express.json({ limit: "256kb" });
  // ผลอนุมัติจาก Agency Care ต้องตรวจลายเซ็นกับ body ดิบทุกไบต์ จึงไม่ parse เป็น JSON ก่อน
  const rawBody = express.raw({ type: () => true, limit: "64kb" });
  app.use((req, res, next) =>
    (req.path === AGENCY_CARE_DECISIONS_PATH ? rawBody : isLargeBodyPath(req.path) ? largeJson : smallJson)(req, res, next),
  );

  app.use(localizeResponses); // หน้าเว็บส่ง X-App-Lang: en → แปลข้อความ error ของเซิร์ฟเวอร์เป็นอังกฤษ
  app.use(requestLogger); // log 4xx/5xx และ request ช้า เป็น JSON ให้ Cloud Logging

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", db: "ok" });
    } catch (e) {
      // ข้อความ error ของ Prisma มีชื่อ host / user / ฐานข้อมูล จึงเก็บไว้ใน log ไม่ส่งออกไป
      console.error("[health] database unreachable:", (e as Error).message);
      res.status(500).json({ status: "error", db: "unreachable" });
    }
  });

  // จำกัดอัตราการเรียก API ที่เปิดให้คนนอก (/api/rooms ดึงทั้งตารางและคืนสถานะห้องค้างทุกครั้ง)
  // ข้ามเฉพาะผู้ที่ล็อกอินด้วย token ที่ใช้ได้จริง — เดิมข้ามเมื่อ "มี" header Authorization เฉย ๆ
  // ซึ่งแนบ Bearer อะไรก็ได้มาก็หลุดการจำกัด แล้วยิงถล่ม /api/rooms ได้ไม่จำกัด
  app.use("/api", (req, res, next) => {
    if (req.method !== "GET" || readToken(getBearer(req))) return next();
    const key = clientIp(req);
    const r = publicApiLimiter.check(key);
    if (r.limited) {
      res.setHeader("Retry-After", String(r.retryAfterSec));
      return res.status(429).json({ error: "Too many requests", retryAfterSec: r.retryAfterSec });
    }
    publicApiLimiter.hit(key);
    next();
  });

  app.use(blockSuspendedAccounts); // บัญชีที่ถูกระงับ: token เดิมใช้ไม่ได้ทุก endpoint ต้องอยู่ก่อน router ทุกตัว
  app.use(enforceSingleDevice);   // ล็อกอินได้ทีละเครื่อง: ปฏิเสธ token ของเครื่องที่ถูกแทนด้วยการล็อกอินใหม่ (เฉพาะบัญชีที่เปิดธง)
  app.use(requirePasswordChange);   // บัญชีที่ต้องเปลี่ยนรหัสผ่านครั้งแรก: ปฏิเสธทุก endpoint ยกเว้นล็อกอิน/me/เปลี่ยนรหัสผ่าน
  app.use(blockReadOnlyWrites);   // โหมดตรวจสอบ (Audit): ปฏิเสธทุกคำขอที่เขียนข้อมูล ต้องอยู่ก่อน router ทุกตัว
  app.use(authRouter);
  app.use(roomAdminRouter);
  app.use(roomsRouter);
  app.use(usersRouter);
  app.use(agencyRouter);
  app.use(quotationsRouter);
  app.use(miscRouter);
  app.use(webhooksRouter);
  app.use(projectsRouter);
  app.use(integrationRouter);
  app.use(ssoRouter);
  app.use(activityRouter);
  app.use(salesSupportRouter);
  app.use(auditRouter);
  app.use(discountDecisionsRouter);

  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);

  // ---------- Frontend ----------
  if (!isProduction) {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".html") || filePath.endsWith("sw.js") || filePath.endsWith(".webmanifest")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );
    app.get(/.*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Booking server running on http://localhost:${PORT} (${isProduction ? "production" : "development"})`);
    startWebhookWorker(); // ส่งคิว webhook → Agency Care (ถ้าตั้งค่า AGENCY_CARE_WEBHOOK_URL/SECRET)
  });

  process.on("SIGTERM", () => {
    console.log("SIGTERM received: closing HTTP server");
    stopWebhookWorker();
    server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
