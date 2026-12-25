import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const prisma: any = {
    user: { findUnique: vi.fn() },
    userPermission: { findUnique: vi.fn() },
    agencyPermission: { findMany: vi.fn().mockResolvedValue([]) },
    room: { findMany: vi.fn() },
    roomType: { findMany: vi.fn().mockResolvedValue([]) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma));
  return { prisma };
});

import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prisma } from "../db";
import { signToken } from "../auth";
import { roomsRouter } from "./rooms";

/** GET /api/rooms — ราคาห้องที่ไม่ว่างต้องไม่ออกจาก API สำหรับผู้ที่ไม่มีสิทธิ์ (ทดสอบผ่านเส้นทางจริง) */
let server: Server;
let base = "";
let caller: { isAdmin: boolean; perm: { functions: Record<string, boolean> } | null };
const token = () => signToken({ uid: "u1", name: "U One", isAdmin: caller.isAdmin, isAgency: false });
const get = () => fetch(`${base}/api/rooms`, { headers: { Authorization: `Bearer ${token()}` } }).then((r) => r.json());

const dbRoom = (room: string, status: string) => ({
  id: room, project: "Project LOVEIT", building: "A", floor: "5", room, status, size: "26", sizeValue: 26, view: "", price: 3_000_000,
  priceTC: 2_900_000, priceFQ: 3_100_000, priceTQ: 2_950_000, type: "1BED", quota: "", payment: "", customer: "", mobile: "", sale: "",
  agency: "", note: "", bookingId: "", bookingTime: "", lastUpdate: new Date("2026-12-24T00:00:00Z"), lockedBy: null, lockExpires: null,
  direction: "", imageUrl: "", sortOrder: 0, version: 1, updatedBy: "",
});

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(roomsRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => { server.close(() => ok()); }));
beforeEach(() => {
  caller = { isAdmin: false, perm: { functions: {} } };
  vi.mocked(prisma.user.findUnique).mockReset().mockImplementation((async () => ({ isAdmin: caller.isAdmin, isAgency: false })) as any);
  vi.mocked(prisma.userPermission.findUnique).mockReset().mockImplementation((async () => caller.perm && { ...caller.perm, projects: {} }) as any);
  // ครั้งแรกคือ expireStaleHolds (ไม่มีห้องค้าง) ครั้งถัดไปคือรายการห้อง
  vi.mocked(prisma.room.findMany).mockReset().mockImplementation((async (a: any) => (a?.where?.status ? [] : [dbRoom("A501", "Available"), dbRoom("A502", "Reserved"), dbRoom("A503", "Booked")])) as any);
});

const byRoom = (j: any) => Object.fromEntries(j.data.map((r: any) => [r.Room, r]));

describe("GET /api/rooms กับราคาห้องที่ไม่ว่าง", () => {
  it("พนักงานทั่วไป (ไม่มี report.view / room.price_edit): ห้องว่างเห็นราคา ห้องจอง/ขายแล้วราคาเป็น 0 แต่สถานะยังอยู่", async () => {
    const r = byRoom(await get());
    expect(r.A501.PriceFQ).toBe(3_100_000);
    for (const k of ["A502", "A503"]) expect([r[k].Price, r[k].PriceTC, r[k].PriceTQ, r[k].PriceFQ], k).toEqual([0, 0, 0, 0]);
    expect(r.A502.Status).toBe("Reserved");
    expect(r.A503.Status).toBe("Booked");
  });

  it("Admin เห็นราคาทุกห้อง", async () => {
    caller = { isAdmin: true, perm: null };
    const r = byRoom(await get());
    expect(r.A503.PriceFQ).toBe(3_100_000);
  });

  it("ผู้ดู Manager Dashboard (report.view) หรือผู้แก้ราคา (room.price_edit) เห็นราคาทุกห้อง — ต้องใช้คิดยอดขาย/แก้ราคา", async () => {
    for (const fn of ["report.view", "room.price_edit"]) {
      caller = { isAdmin: false, perm: { functions: { [fn]: true } } };
      expect(byRoom(await get()).A503.PriceFQ, fn).toBe(3_100_000);
    }
  });
});
