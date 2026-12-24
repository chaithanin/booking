import type { NextFunction, Request, Response } from "express";
import { localizeBody, type Lang } from "./thaiText";

export type { Lang };

/**
 * ภาษาของหน้าเว็บที่เรียก — หน้าเว็บส่งหัว X-App-Lang (th|en) มากับทุก request
 * ไม่ส่ง = ไทย (พฤติกรรมเดิมของสคริปต์/Agency Care/integration ภายนอกไม่เปลี่ยน)
 */
export const langOf = (req: Pick<Request, "headers">): Lang => {
  const h = req.headers?.["x-app-lang"];
  return String(Array.isArray(h) ? h[0] : h ?? "").toLowerCase() === "en" ? "en" : "th";
};

/** แปลข้อความ error/warning ในตัว response เป็นอังกฤษเมื่อหน้าเว็บขอ en */
export function localizeResponses(req: Request, res: Response, next: NextFunction) {
  if (langOf(req) === "en") {
    const json = res.json.bind(res);
    res.json = (body?: unknown) => json(localizeBody("en", body));
  }
  next();
}
