import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const prisma: any = {
    user: { findUnique: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    quotation: { findUnique: vi.fn(), create: vi.fn() },
    quotationRequest: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    room: { findFirst: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $queryRaw: vi.fn(),
  };
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma));
  return { prisma };
});

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { signToken } from "../auth";
import { lockUnitForQuotation, quotationsRouter } from "./quotations";
import { QUOTATION_UNAVAILABLE_CODE, QUOTATION_UNAVAILABLE_MESSAGE } from "../../src/lib/quotation";

let server: Server;
let base = "";
const token = () => signToken({ uid: "sale1", name: "Sale One", isAdmin: false, isAgency: false });
const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: JSON.stringify(body) });

const body = { QuotationNo: "LV0024122601", Project: "Project LOVEIT", Unit: "A101", Quota: "Thai", ContactName: "Somchai Jaidee", Phone: "081-234-5678", Email: "sales@agency.example", Date: "2026-12-24", Remark: "Unit: A101, Quota: Thai" };

/** สถานะห้องในฐานข้อมูลที่ SELECT … FOR SHARE จะเห็น */
const roomStatus = (status: string | null) =>
  vi.mocked(prisma.$queryRaw as any).mockReset().mockResolvedValue(status === null ? [] : [{ status }]);

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(quotationsRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MANGO_CHECK = "off"; // ไม่ยิง Mango จริง
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  vi.mocked(prisma.user.findUnique).mockReset().mockResolvedValue({ isAdmin: false } as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockResolvedValue({ functions: { "quotation.create": true } } as any);
  vi.mocked(prisma.quotation.findUnique).mockReset().mockResolvedValue(null);
  vi.mocked(prisma.quotation.create).mockReset().mockImplementation((async (a: any) => ({ ...a.data, createdAt: new Date("2026-12-24T00:00:00Z") })) as any);
  vi.mocked(prisma.quotationRequest.create).mockReset().mockImplementation((async (a: any) => ({ ...a.data, createdAt: new Date() })) as any);
  vi.mocked(prisma.quotationRequest.findUnique).mockReset().mockResolvedValue(null);
  vi.mocked(prisma.$transaction as any).mockClear();
});

describe("lockUnitForQuotation", () => {
  const tx = (rows: { status: string }[]) => ({ $queryRaw: vi.fn().mockResolvedValue(rows) });
  it("ว่างผ่าน / จอง-รอชำระ-ขายแล้วไม่ผ่าน / ไม่มีห้องในระบบ (กรอกเอง) ผ่าน", async () => {
    expect(await lockUnitForQuotation(tx([{ status: "Available" }]), "P", "1")).toBe(true);
    for (const s of ["Reserved", "Pending", "Waiting Payment", "Booked"]) expect(await lockUnitForQuotation(tx([{ status: s }]), "P", "1"), s).toBe(false);
    expect(await lockUnitForQuotation(tx([]), "P", "1")).toBe(true);
    expect(await lockUnitForQuotation(tx([{ status: "Booked" }]), "", "")).toBe(true); // ไม่มีห้องให้ตรวจ
  });
  it("ล็อกแถวแบบ FOR SHARE เพื่อต่อคิวกับการจอง (FOR UPDATE)", async () => {
    const t = tx([{ status: "Available" }]);
    await lockUnitForQuotation(t, "P", "1");
    expect(String((t.$queryRaw.mock.calls[0][0] as string[]).join("?"))).toContain("FOR SHARE");
  });
});

describe("POST /api/quotations กับห้องที่ไม่ว่าง", () => {
  it("ห้องว่าง: ออกใบได้ 201 ในธุรกรรมเดียวกับการตรวจสถานะ", async () => {
    roomStatus("Available");
    const r = await post("/api/quotations", body);
    expect(r.status).toBe(201);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.quotation.create).toHaveBeenCalledTimes(1);
  });

  for (const status of ["Reserved", "Pending", "Waiting Payment", "Booked"]) {
    it(`ห้อง ${status}: ปฏิเสธ 409 พร้อมข้อความที่กำหนด และไม่สร้างใบ`, async () => {
      roomStatus(status);
      const r = await post("/api/quotations", body);
      expect(r.status).toBe(409);
      const j = await r.json();
      expect(j.error).toBe(QUOTATION_UNAVAILABLE_MESSAGE);
      expect(j.error).toBe("This unit is no longer available for quotation.");
      expect(j.code).toBe(QUOTATION_UNAVAILABLE_CODE);
      expect(prisma.quotation.create).not.toHaveBeenCalled();
    });
  }

  it("ห้องที่ไม่มีในฐานข้อมูล (กรอกเอง) ออกใบได้เหมือนเดิม", async () => {
    roomStatus(null);
    expect((await post("/api/quotations", body)).status).toBe(201);
  });

  it("ห้องเพิ่งถูกจองระหว่างที่เซลส์เปิดฟอร์มค้าง: หน้าจอยังเห็นว่าง แต่เซิร์ฟเวอร์ตรวจซ้ำแล้วปฏิเสธ", async () => {
    roomStatus("Available");
    expect((await post("/api/quotations", body)).status).toBe(201);
    roomStatus("Reserved"); // เซลส์อีกคนจองห้องนี้ไปแล้ว
    expect((await post("/api/quotations", { ...body, QuotationNo: "LV0024122602" })).status).toBe(409);
    expect(prisma.quotation.create).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/quotation-requests กับห้องที่ไม่ว่าง", () => {
  const reqBody = { project: "Project LOVEIT", room: "A101", quota: "Thai", customerName: "Somchai Jaidee", pdfData: { Project: "Project LOVEIT", Unit: "A101", ContactName: "Somchai Jaidee", Phone: "081-234-5678", Email: "sales@agency.example" } };
  it("ห้องที่ขายแล้ว: ขอไม่ได้", async () => {
    roomStatus("Booked");
    const r = await post("/api/quotation-requests", reqBody);
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe(QUOTATION_UNAVAILABLE_MESSAGE);
    expect(prisma.quotationRequest.create).not.toHaveBeenCalled();
  });
  it("ห้องว่าง: ขอได้", async () => {
    roomStatus("Available");
    expect((await post("/api/quotation-requests", reqBody)).status).toBe(201);
  });
});

describe("ชื่อเต็มลูกค้า + เบอร์/อีเมลของเอเจนซี่ (ฝั่งเซิร์ฟเวอร์ตรวจซ้ำ)", () => {
  const reqBody = { project: "Project LOVEIT", room: "A101", quota: "Thai", customerName: "Somchai Jaidee", pdfData: { Project: "Project LOVEIT", Unit: "A101", ContactName: "Somchai Jaidee", Phone: "081-234-5678", Email: "sales@agency.example" } };
  it("ชื่อลูกค้าคำเดียว / ว่าง: ออกใบไม่ได้", async () => {
    roomStatus("Available");
    for (const ContactName of ["Customer", "  ", "", "A B"]) {
      const r = await post("/api/quotations", { ...body, ContactName });
      expect(r.status, ContactName).toBe(400);
      expect((await r.json()).code).toBe("QUOTATION_CONTACT_INVALID");
    }
    expect(prisma.quotation.create).not.toHaveBeenCalled();
  });
  it("ไม่มีเบอร์โทรหรืออีเมลของเอเจนซี่ หรือรูปแบบผิด: ออกใบไม่ได้", async () => {
    roomStatus("Available");
    for (const patch of [{ Phone: "" }, { Phone: "abc" }, { Phone: "12345" }, { Email: "" }, { Email: "not-an-email" }]) {
      const r = await post("/api/quotations", { ...body, ...patch });
      expect(r.status, JSON.stringify(patch)).toBe(400);
    }
  });
  it("คำขอส่วนลดก็ตรวจเหมือนกัน", async () => {
    roomStatus("Available");
    expect((await post("/api/quotation-requests", { ...reqBody, customerName: "Somchai" , pdfData: { ...reqBody.pdfData, ContactName: "Somchai" } })).status).toBe(400);
    expect((await post("/api/quotation-requests", { ...reqBody, pdfData: { ...reqBody.pdfData, Email: "" } })).status).toBe(400);
    expect((await post("/api/quotation-requests", reqBody)).status).toBe(201);
  });
});
