import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOM_STATUSES } from "../lib/rooms";
import { FUNCTION_IDS } from "../../src/services/userPermission";
import { STATUS_FUNCTION } from "./rooms";

/**
 * ด่านกันถอยหลัง: ทุก endpoint ที่เขียนข้อมูลต้องระบุสิทธิ์ที่ต้องใช้อย่างชัดเจน
 *
 * บทเรียนจาก audit: /api/rooms/update เคยใช้แค่ requireAuth ทำให้ผู้ใช้ที่ล็อกอินคนใดก็ได้
 * เปลี่ยนสถานะห้องและล้างข้อมูลลูกค้าได้ทุกโครงการ การซ่อนปุ่มในหน้าจอไม่ใช่การควบคุมสิทธิ์
 *
 * เพิ่ม route ใหม่ที่ใช้แค่ requireAuth แล้ว test นี้จะแดง ต้องเลือกอย่างใดอย่างหนึ่ง:
 *   1. ใส่ requireFunction("...") / requireAdmin / requireApiKey(...)  ← ปกติควรทำแบบนี้
 *   2. ตรวจสิทธิ์เองข้างใน handler แล้วมาขึ้นทะเบียนใน INNER_CHECK พร้อมเหตุผล
 */

const ROUTES_DIR = path.join(__dirname);
const WRITE_METHODS = new Set(["post", "put", "patch", "delete"]);
const GUARDS = ["requireFunction(", "requireAdmin", "requireApiKey("];

/** route ที่ตรวจสิทธิ์เองข้างใน handler (ตรวจด้วยตาแล้วว่าตรวจจริง) */
const INNER_CHECK: Record<string, string> = {
  "POST /api/rooms/update": "ตรวจสิทธิ์ตามสถานะเป้าหมายด้วย userHasFunction (STATUS_FUNCTION)",
  "POST /api/queue": "ใช้รหัสคิวของจอ TV (queueAuthorized) ไม่ใช่บัญชีผู้ใช้",
  "DELETE /api/queue": "ใช้รหัสคิวของจอ TV (queueAuthorized) ไม่ใช่บัญชีผู้ใช้",
  "POST /api/queue/auth": "endpoint ตรวจรหัสคิวเอง",
  "POST /api/auth/login": "endpoint ล็อกอิน",
  "POST /api/auth/change-password": "ยืนยันรหัสผ่านเดิมของตัวเองข้างใน",
  "PUT /api/auth/avatar": "requireAuth + แก้ได้เฉพาะรูปของผู้เรียกเอง (uid จาก token) และตรวจชนิด/ขนาดรูปด้วย parseAvatar",
  "POST /api/project/select": "ตรวจว่า agency_id เป็นของผู้เรียกเองด้วย mayReadAgency",
  "POST /api/activity/pricelist-download": "requireAuth + บันทึกกิจกรรมของผู้เรียกเองเท่านั้น (agencyActor จากฐานข้อมูลสด) ไม่แก้ข้อมูลในระบบ แค่ใส่คิวส่ง Agency Care",
  "POST /api/activity/quotation-download": "requireAuth + ใบเสนอราคาต้องเป็นของเอเจนซี่ผู้เรียกเอง ไม่แก้ข้อมูลในระบบ แค่ใส่คิวส่ง Agency Care",
  "POST /api/sales-support-requests": "requireAuth + บัญชีเอเจนซี่ล้วนตามฐานข้อมูลสด (agencyActor) ห้องต้องมีอยู่และ Available ราคาอ่านจากฐานข้อมูล จำกัดอัตรา ไม่แก้ข้อมูลในระบบ แค่ใส่คิวส่ง Agency Care",
  "POST /api/integrations/agency-care/discount-decisions": "ไม่ใช่ผู้ใช้ — ยืนยันด้วยลายเซ็น HMAC ของ Agency Care (secret เดียวกับ webhook) + timestamp ±5 นาที, 503 ถ้ายังไม่ตั้ง secret",
  "POST /api/audit/download": "requireAuth + บันทึกกิจกรรมของผู้เรียกเองเท่านั้น (ผู้กระทำมาจาก token) ไม่แก้ข้อมูลธุรกิจ แค่เพิ่มแถว audit ของตัวเอง จำกัด 60 ครั้ง/นาที/บัญชี",
  "POST /api/sso/agency-care/ticket": "ออกตั๋วให้ตัวผู้เรียกเองเท่านั้น (sub = uid ที่ล็อกอิน) ต้องเป็นบัญชีเอเจนซี่ที่ผูก agencyCode ตามฐานข้อมูลสด ไม่เขียนข้อมูล ปิดอยู่จนกว่าจะตั้งคีย์",
};

/**
 * ยังไม่ได้แก้ — แต่ละข้อมาจากรายงาน audit และรอคิวแก้อยู่
 * ตอนนี้ว่างแล้ว ห้ามเพิ่มรายการใหม่ (มี test บังคับไว้ด้านล่าง)
 */
const KNOWN_GAPS: Record<string, string> = {};

interface RouteDef { method: string; routePath: string; middleware: string; file: string; line: number; guarded: boolean }

/** ชื่อย่อของ middleware ในไฟล์ เช่น `const manage = requireFunction("project.manage")` */
function guardAliases(source: string): string[] {
  const out: string[] = [];
  const re = /^\s*const\s+(\w+)\s*=\s*(requireFunction\(|requireAdmin|requireApiKey\()/gm;
  for (let m = re.exec(source); m; m = re.exec(source)) out.push(m[1]);
  return out;
}

function collectRoutes(): RouteDef[] {
  const out: RouteDef[] = [];
  for (const file of readdirSync(ROUTES_DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    const source = readFileSync(path.join(ROUTES_DIR, file), "utf8");
    const guards = [...GUARDS, ...guardAliases(source).map((a) => `${a},`)];
    source.split("\n").forEach((line, i) => {
      const m = /^\s*\w+Router\.(get|post|put|patch|delete)\(\s*"([^"]+)"\s*,?(.*)$/.exec(line);
      if (!m) return;
      const middleware = m[3];
      out.push({ method: m[1], routePath: m[2], middleware, file, line: i + 1, guarded: guards.some((g) => middleware.includes(g)) });
    });
  }
  return out;
}

describe("authorization guards on write endpoints", () => {
  const routes = collectRoutes();

  it("พบ route ครบ (กันกรณี regex พังเงียบ ๆ)", () => {
    expect(routes.length).toBeGreaterThan(50);
    expect(routes.filter((r) => WRITE_METHODS.has(r.method)).length).toBeGreaterThan(20);
  });

  it("ทุก endpoint ที่เขียนข้อมูลมีด่านสิทธิ์ หรือขึ้นทะเบียนไว้พร้อมเหตุผล", () => {
    const unguarded = routes
      .filter((r) => WRITE_METHODS.has(r.method))
      .filter((r) => !r.guarded)
      .map((r) => ({ key: `${r.method.toUpperCase()} ${r.routePath}`, where: `${r.file}:${r.line}` }))
      .filter((r) => !(r.key in INNER_CHECK) && !(r.key in KNOWN_GAPS));

    expect(unguarded, `endpoint ที่เขียนข้อมูลแต่ไม่มีด่านสิทธิ์:\n${unguarded.map((u) => `  ${u.key}  (${u.where})`).join("\n")}`).toEqual([]);
  });

  it("ไม่มี endpoint ที่เขียนข้อมูลค้างอยู่โดยไม่มีด่านสิทธิ์อีกแล้ว", () => {
    expect(Object.keys(KNOWN_GAPS)).toEqual([]);
  });

  it("ทุกรายการที่ขึ้นทะเบียนไว้ยังมีอยู่จริง (ลบ route แล้วต้องลบออกจากทะเบียนด้วย)", () => {
    const actual = new Set(routes.map((r) => `${r.method.toUpperCase()} ${r.routePath}`));
    for (const key of [...Object.keys(INNER_CHECK), ...Object.keys(KNOWN_GAPS)]) {
      expect(actual.has(key), `${key} อยู่ในทะเบียนแต่ไม่มี route นี้แล้ว`).toBe(true);
    }
  });
});

describe("STATUS_FUNCTION — สิทธิ์ต่อสถานะห้อง", () => {
  it("ครอบคลุมทุกสถานะที่ระบบมี", () => {
    for (const status of ROOM_STATUSES) {
      expect(STATUS_FUNCTION[status], `ไม่ได้กำหนดสิทธิ์สำหรับสถานะ "${status}"`).toBeTruthy();
    }
    expect(Object.keys(STATUS_FUNCTION).sort()).toEqual([...ROOM_STATUSES].sort());
  });

  it("อ้างถึงเฉพาะ function id ที่มีอยู่จริงในตารางสิทธิ์", () => {
    for (const [status, fn] of Object.entries(STATUS_FUNCTION)) {
      expect(FUNCTION_IDS.has(fn), `${status} → "${fn}" ไม่มีใน ALL_FUNCTIONS`).toBe(true);
    }
  });

  it("แยกสิทธิ์จองออกจากสิทธิ์ยืนยันขาย", () => {
    expect(STATUS_FUNCTION["Booked"]).toBe("booking.confirm");
    expect(STATUS_FUNCTION["Waiting Payment"]).toBe("booking.create");
    expect(STATUS_FUNCTION["Pending"]).toBe("reservation.reserve");
    expect(STATUS_FUNCTION["Available"]).toBe("reservation.cancel");
    expect(new Set(Object.values(STATUS_FUNCTION)).size).toBeGreaterThan(1);
  });
});
