import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ด่านกันถอยหลัง: ต้องล็อกอินก่อนถึงจะเห็นข้อมูลใดๆ ได้
 *
 * ทุก endpoint ของระบบ (อ่านและเขียน) ต้องมีด่านที่ปฏิเสธคนที่ยังไม่ล็อกอิน
 * (requireAuth / requireFunction / requireAdmin / requireApiKey) — `optionalAuth` ไม่นับ
 * เพราะปล่อยผู้เยี่ยมชมผ่านไปด้วย ที่เหลือต้องขึ้นทะเบียนไว้ด้านล่างพร้อมเหตุผล
 *
 * เพิ่ม route ใหม่ที่ไม่มีด่านแล้ว test นี้จะแดง
 */

const ROUTES_DIR = path.join(__dirname);
const GUARDS = ["requireAuth", "requireFunction(", "requireAdmin", "requireApiKey("];

/** endpoint ที่เปิดให้คนที่ยังไม่ล็อกอินเรียกได้ — ต้องมีเหตุผล และห้ามคืนข้อมูลธุรกิจ */
const PUBLIC: Record<string, string> = {
  "POST /api/auth/login": "endpoint ล็อกอินเอง (จำกัดอัตราต่อ IP)",
  "GET /api/external/info": "ผู้เยี่ยมชมได้แค่ { status: \"active\" } — ใช้เช็คว่าระบบเปิดอยู่ ไม่มีข้อมูลธุรกิจ",
  "GET /api/integration/v1/health": "health check ของ Integration API คืน { ok } เท่านั้น",
  "POST /api/queue/auth": "ตรวจรหัสคิวของจอ TV (ไม่ใช่บัญชีผู้ใช้) จำกัดอัตราต่อ IP",
  "GET /api/queue": "จอ TV แสดงคิว — ยืนยันด้วยรหัสคิว (queueReadable) ในตัว handler",
  "POST /api/queue": "ใช้รหัสคิวของจอ TV (queueAuthorized)",
  "DELETE /api/queue": "ใช้รหัสคิวของจอ TV (queueAuthorized)",
  "POST /api/integrations/agency-care/discount-decisions": "ไม่ใช่ผู้ใช้ — ยืนยันด้วยลายเซ็น HMAC ของ Agency Care + timestamp",
};

interface RouteDef { method: string; routePath: string; middleware: string; file: string; line: number }

function guardAliases(source: string): string[] {
  const out: string[] = [];
  const re = /^\s*const\s+(\w+)\s*=\s*(requireAuth|requireFunction\(|requireAdmin|requireApiKey\()/gm;
  for (let m = re.exec(source); m; m = re.exec(source)) out.push(m[1]);
  return out;
}

function collectRoutes(): (RouteDef & { guarded: boolean })[] {
  const out: (RouteDef & { guarded: boolean })[] = [];
  for (const file of readdirSync(ROUTES_DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    const source = readFileSync(path.join(ROUTES_DIR, file), "utf8");
    const guards = [...GUARDS, ...guardAliases(source).map((a) => `${a},`)];
    source.split("\n").forEach((line, i) => {
      const m = /^\s*\w+Router\.(get|post|put|patch|delete)\(\s*"([^"]+)"\s*,?(.*)$/.exec(line);
      if (!m) return;
      out.push({ method: m[1], routePath: m[2], middleware: m[3], file, line: i + 1, guarded: guards.some((g) => m[3].includes(g)) });
    });
  }
  return out;
}

describe("ต้องล็อกอินก่อนเห็นข้อมูล", () => {
  const routes = collectRoutes();
  const keyOf = (r: RouteDef) => `${r.method.toUpperCase()} ${r.routePath}`;

  it("พบ route ครบ (กันกรณี regex พังเงียบ ๆ)", () => {
    expect(routes.length).toBeGreaterThan(80);
    expect(routes.filter((r) => r.method === "get").length).toBeGreaterThan(30);
  });

  it("ทุก endpoint มีด่านล็อกอิน หรือขึ้นทะเบียนเป็นสาธารณะพร้อมเหตุผล", () => {
    const open = routes.filter((r) => !r.guarded && !(keyOf(r) in PUBLIC));
    expect(open.map((r) => `${keyOf(r)}  (${r.file}:${r.line})`), "endpoint ที่คนยังไม่ล็อกอินเรียกได้").toEqual([]);
  });

  it("ไม่มี endpoint ไหนใช้ optionalAuth เป็นด่านเดียว ยกเว้นที่ขึ้นทะเบียนไว้", () => {
    const optional = routes.filter((r) => r.middleware.includes("optionalAuth") && !(keyOf(r) in PUBLIC));
    expect(optional.map((r) => `${keyOf(r)}  (${r.file}:${r.line})`)).toEqual([]);
  });

  it("ทุกรายการในทะเบียนสาธารณะยังมี route จริง และไม่มี route ข้อมูลหลักอยู่ในนั้น", () => {
    const actual = new Set(routes.map(keyOf));
    for (const key of Object.keys(PUBLIC)) expect(actual.has(key), `${key} อยู่ในทะเบียนแต่ไม่มี route นี้แล้ว`).toBe(true);
    for (const key of ["GET /api/rooms", "GET /api/projects", "GET /api/floor-plans", "GET /api/room-details/:key"]) {
      expect(key in PUBLIC, `${key} ต้องล็อกอินก่อน`).toBe(false);
      expect(actual.has(key), `${key} ต้องมี route`).toBe(true);
    }
  });
});
