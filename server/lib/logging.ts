import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";
import { readToken, getBearer } from "../auth";

/**
 * Request log + error handler แบบ structured JSON (Cloud Logging อ่านฟิลด์ severity/httpRequest ได้ทันที)
 * - บันทึกเฉพาะ /api ที่ตอบ 4xx/5xx หรือช้ากว่า SLOW_REQUEST_MS (ค่าเริ่มต้น 2000 ms) เพื่อไม่ให้ log ล้น
 * - ตั้ง LOG_ALL_REQUESTS=true เพื่อบันทึกทุก request (debug)
 * - ไม่บันทึก body/Authorization/รหัสผ่าน
 */
const SLOW_MS = Number(process.env.SLOW_REQUEST_MS || 2000);
const LOG_ALL = process.env.LOG_ALL_REQUESTS === "true";

export function severityOf(status: number): "INFO" | "WARNING" | "ERROR" {
  if (status >= 500) return "ERROR";
  if (status >= 400) return "WARNING";
  return "INFO";
}

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith("/api")) return next();
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const status = res.statusCode;
    if (!LOG_ALL && status < 400 && ms < SLOW_MS) return;
    const user = readToken(getBearer(req));
    const entry = {
      severity: status >= 400 ? severityOf(status) : "NOTICE",
      message: `${req.method} ${req.path} ${status} ${ms.toFixed(0)}ms`,
      httpRequest: { requestMethod: req.method, requestUrl: req.originalUrl, status, latency: `${(ms / 1000).toFixed(3)}s`, remoteIp: req.ip, userAgent: req.headers["user-agent"] },
      user: user?.uid ?? null,
      slow: ms >= SLOW_MS,
    };
    console.log(JSON.stringify(entry));
  });
  next();
}

/** จับ error ที่หลุดจาก route (Express 5 ส่ง async error มาที่นี่เอง) — ตอบ JSON ไม่โชว์ stack ให้ผู้ใช้ */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const e = err as { status?: number; statusCode?: number; message?: string; type?: string; stack?: string };
  const status = e.status ?? e.statusCode ?? 500;
  const isClientError = status >= 400 && status < 500;
  console.log(JSON.stringify({
    severity: isClientError ? "WARNING" : "ERROR",
    message: `${req.method} ${req.path} -> ${status}: ${e.message ?? "unknown error"}`,
    stack: isClientError ? undefined : e.stack,
    user: readToken(getBearer(req))?.uid ?? null,
    remoteIp: req.ip,
  }));
  if (res.headersSent) return;
  // body-parser errors (JSON พัง / ใหญ่เกิน) มี status มาให้แล้ว ส่งข้อความสั้น ๆ กลับได้
  res.status(status).json({ error: isClientError ? (e.message || "Bad request") : "Internal server error" });
};
