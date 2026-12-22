import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ prisma: { user: { findUnique: vi.fn() } } }));

import jwt from "jsonwebtoken";
import { prisma } from "../db";
import { enforceSingleDevice, jwtSecret, readToken, signToken } from "../auth";
import { SESSION_REPLACED_CODE, SINGLE_DEVICE_FUNCTION, SessionStateCache, hasSingleDeviceFlag, isSessionCheckedPath, newSessionId, sessionAllowed, sessionStateCache } from "./singleSession";

describe("hasSingleDeviceFlag", () => {
  it("เปิดเฉพาะเมื่อค่าเป็น true จริงๆ", () => {
    expect(hasSingleDeviceFlag({ [SINGLE_DEVICE_FUNCTION]: true })).toBe(true);
    expect(hasSingleDeviceFlag({ [SINGLE_DEVICE_FUNCTION]: false })).toBe(false);
    expect(hasSingleDeviceFlag({ [SINGLE_DEVICE_FUNCTION]: "true" })).toBe(false);
    expect(hasSingleDeviceFlag({})).toBe(false);
    expect(hasSingleDeviceFlag(null)).toBe(false);
    expect(hasSingleDeviceFlag(undefined)).toBe(false);
  });
});

describe("sessionAllowed", () => {
  const on = (activeSessionId: string | null) => ({ singleDevice: true, activeSessionId });
  it("ไม่เปิดธง ผ่านเสมอ ไม่ว่า token มี sid หรือไม่", () => {
    expect(sessionAllowed({ singleDevice: false, activeSessionId: "x" }, undefined)).toBe(true);
    expect(sessionAllowed({ singleDevice: false, activeSessionId: "x" }, "old")).toBe(true);
    expect(sessionAllowed(null, undefined)).toBe(true); // บัญชีไม่อยู่แล้ว ให้ด่านอื่นจัดการ
  });
  it("เปิดธง ผ่านเฉพาะ sid ที่ตรงกับเซสชันปัจจุบัน", () => {
    expect(sessionAllowed(on("A"), "A")).toBe(true);
    expect(sessionAllowed(on("B"), "A")).toBe(false); // เครื่องเดิมถูกแทนด้วยเครื่องใหม่
  });
  it("เปิดธงแล้ว token เก่าที่ไม่มี sid ต้องล็อกอินใหม่ และเซสชันที่ยังไม่เคยตั้งก็ไม่ผ่าน", () => {
    expect(sessionAllowed(on("A"), undefined)).toBe(false);
    expect(sessionAllowed(on(null), undefined)).toBe(false);
    expect(sessionAllowed(on(null), "A")).toBe(false);
  });
});

describe("isSessionCheckedPath", () => {
  it("ล็อกอินไม่ถูกตรวจ แต่เส้นทางอื่นรวม /api/auth/me ถูกตรวจ", () => {
    expect(isSessionCheckedPath("/api/auth/login")).toBe(false);
    expect(isSessionCheckedPath("/api/auth/login/")).toBe(false);
    expect(isSessionCheckedPath("/api/auth/me")).toBe(true);
    expect(isSessionCheckedPath("/api/rooms")).toBe(true);
    expect(isSessionCheckedPath("/api/auth/change-password")).toBe(true);
  });
});

describe("newSessionId", () => {
  it("สุ่มไม่ซ้ำและยาวพอ", () => {
    const ids = new Set(Array.from({ length: 50 }, newSessionId));
    expect(ids.size).toBe(50);
    expect([...ids][0].length).toBeGreaterThanOrEqual(32);
  });
});

describe("SessionStateCache", () => {
  it("ใช้ค่าในแคชภายใน ttl แล้วโหลดใหม่เมื่อหมดเวลาหรือถูกล้าง", async () => {
    let t = 1000;
    const cache = new SessionStateCache(5000, () => t);
    const load = vi.fn(async () => ({ singleDevice: true, activeSessionId: "A" }));
    await cache.get("u", load);
    await cache.get("u", load);
    expect(load).toHaveBeenCalledTimes(1);
    t += 5001;
    await cache.get("u", load);
    expect(load).toHaveBeenCalledTimes(2);
    cache.invalidate("u");
    await cache.get("u", load);
    expect(load).toHaveBeenCalledTimes(3);
  });
  it("แยกต่อผู้ใช้", async () => {
    const cache = new SessionStateCache(5000, () => 1);
    const load = vi.fn(async () => null);
    await cache.get("a", load);
    await cache.get("b", load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("token sid", () => {
  it("signToken ฝัง sid และ readToken อ่านกลับได้ ส่วน token ที่ไม่มี sid ได้ผลไม่มี sid", () => {
    const base = { uid: "u1", name: "U", isAdmin: false, isAgency: false };
    expect(readToken(signToken({ ...base, sid: "abc" }))?.sid).toBe("abc");
    expect(readToken(signToken(base))?.sid).toBeUndefined();
    expect(readToken(jwt.sign({ ...base, sid: 123 }, jwtSecret()))?.sid).toBeUndefined();
  });
});

describe("enforceSingleDevice (middleware)", () => {
  const base = { uid: "u1", name: "U", isAdmin: false, isAgency: false };
  const run = async (path: string, token?: string) => {
    const req = { path, headers: token ? { authorization: `Bearer ${token}` } : {} } as any;
    const res: any = { statusCode: 200, body: undefined as any };
    res.status = (c: number) => { res.statusCode = c; return res; };
    res.json = (b: unknown) => { res.body = b; return res; };
    const next = vi.fn();
    await enforceSingleDevice(req, res, next);
    return { res, next };
  };
  const dbRow = (activeSessionId: string | null, singleDevice: boolean) =>
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ activeSessionId, permission: { functions: singleDevice ? { [SINGLE_DEVICE_FUNCTION]: true } : {} } } as any);

  beforeEach(() => {
    vi.mocked(prisma.user.findUnique).mockReset();
    sessionStateCache.invalidate("u1");
  });

  it("ไม่มี token ผ่านไปโดยไม่ query ฐานข้อมูล", async () => {
    const { next } = await run("/api/rooms");
    expect(next).toHaveBeenCalledWith();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("เส้นทางล็อกอินไม่ถูกตรวจ แม้ token เก่าจะถูกแทนแล้ว", async () => {
    dbRow("NEW", true);
    const { res, next } = await run("/api/auth/login", signToken({ ...base, sid: "OLD" }));
    expect(next).toHaveBeenCalledWith();
    expect(res.statusCode).toBe(200);
  });

  it("เครื่องที่ถูกแทนได้ 401 SESSION_REPLACED", async () => {
    dbRow("NEW", true);
    const { res, next } = await run("/api/rooms", signToken({ ...base, sid: "OLD" }));
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
    expect(res.body.code).toBe(SESSION_REPLACED_CODE);
  });

  it("เครื่องปัจจุบันผ่าน", async () => {
    dbRow("NEW", true);
    const { next } = await run("/api/rooms", signToken({ ...base, sid: "NEW" }));
    expect(next).toHaveBeenCalledWith();
  });

  it("บัญชีที่ไม่เปิดธงไม่ถูกแตะ ทั้ง token ที่มีและไม่มี sid", async () => {
    dbRow(null, false);
    expect((await run("/api/rooms", signToken(base))).next).toHaveBeenCalledWith();
    sessionStateCache.invalidate("u1");
    expect((await run("/api/rooms", signToken({ ...base, sid: "X" }))).next).toHaveBeenCalledWith();
  });

  it("เปิดธงทีหลัง token เก่าที่ไม่มี sid ถูกบังคับล็อกอินใหม่", async () => {
    dbRow(null, true);
    const { res, next } = await run("/api/rooms", signToken(base));
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it("บัญชีถูกลบแล้ว ปล่อยให้ด่านอื่นตัดสิน (ไม่ตอบ SESSION_REPLACED)", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    const { next } = await run("/api/rooms", signToken({ ...base, sid: "X" }));
    expect(next).toHaveBeenCalledWith();
  });

  it("ฐานข้อมูลพังส่งต่อเป็น error ไม่ปล่อยผ่านเงียบๆ", async () => {
    vi.mocked(prisma.user.findUnique).mockRejectedValue(new Error("db down"));
    const { next } = await run("/api/rooms", signToken({ ...base, sid: "X" }));
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it("ใช้แคชภายใน ttl: หลายคำขอ query ครั้งเดียว", async () => {
    dbRow("NEW", true);
    const t = signToken({ ...base, sid: "NEW" });
    await run("/api/rooms", t);
    await run("/api/rooms", t);
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
  });
});
