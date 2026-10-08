import { describe, expect, it } from "vitest";
import { resolveRoomLink } from "./roomLink";

type R = { Room: string; Project: string };

const ROOMS: R[] = [
  { Room: "A1203", Project: "loveit" },
  { Room: "A819-820", Project: "loveit" },
  { Room: "A323", Project: "olympus" }, // รหัสซ้ำกับ LOVEIT ได้ — ย่อมาจาก APOLLO323
  { Room: "A323", Project: "loveit" },
  { Room: "PLOT 69", Project: "lumina" },
];
const KNOWN = ["loveit", "lumina", "marina", "olympus", "harmonia", "cgt", "other"] as const;

const call = (over: Partial<Parameters<typeof resolveRoomLink<R>>[0]>) =>
  resolveRoomLink<R>({
    roomParam: "",
    projectParam: "",
    previousRoomParam: "",
    openRoomCode: null,
    activeProject: "loveit",
    knownProjects: KNOWN,
    rooms: ROOMS,
    codeOf: (r) => r.Room,
    projectOf: (r) => r.Project,
    ...over,
  });

describe("resolveRoomLink", () => {
  it("มี ?room= ในโครงการที่เปิดอยู่ → เปิดห้องนั้น", () => {
    expect(call({ roomParam: "A1203", projectParam: "loveit" })).toEqual({
      action: "open",
      room: { Room: "A1203", Project: "loveit" },
    });
  });

  it("รหัสห้องตัวเล็กหรือมีช่องว่างติดมาก็เปิดได้", () => {
    expect(call({ roomParam: " a819-820 ", projectParam: "loveit" })).toMatchObject({
      action: "open",
      room: { Room: "A819-820" },
    });
  });

  it("รหัสห้องซ้ำข้ามโครงการ → เลือกห้องของโครงการที่ลิงก์ระบุ", () => {
    expect(call({ roomParam: "A323", projectParam: "olympus", activeProject: "olympus" })).toEqual({
      action: "open",
      room: { Room: "A323", Project: "olympus" },
    });
    expect(call({ roomParam: "A323", projectParam: "loveit", activeProject: "loveit" })).toEqual({
      action: "open",
      room: { Room: "A323", Project: "loveit" },
    });
  });

  it("ลิงก์ชี้ไปโครงการอื่น → สลับแท็บก่อน ไม่ใช่หาห้องในแท็บเดิมแล้วไม่เจอ", () => {
    // รายการห้องที่ส่งเข้ามาถูกกรองตามแท็บอยู่แล้ว ถ้าไม่สลับแท็บจะหาไม่เจอตลอดไป
    const onlyLoveit = ROOMS.filter((r) => r.Project === "loveit");
    expect(call({ roomParam: "A323", projectParam: "olympus", activeProject: "loveit", rooms: onlyLoveit })).toEqual({
      action: "switchProject",
      project: "olympus",
    });
  });

  it("รหัสโครงการที่ไม่มีจริงต้องไม่ถูกตั้ง — หน้าเว็บจะพังทั้งหน้า", () => {
    expect(call({ roomParam: "A1203", projectParam: "'; DROP TABLE", activeProject: "loveit" })).toEqual({ action: "none" });
    expect(call({ roomParam: "A1203", projectParam: "ไม่มีโครงการนี้", activeProject: "loveit" })).toEqual({ action: "none" });
  });

  it("เปิดห้องอยู่แล้วตรงกับ URL → ไม่ต้องทำอะไร (กันสองเอฟเฟกต์เขียนสลับกันไม่จบ)", () => {
    expect(call({ roomParam: "A1203", projectParam: "loveit", openRoomCode: "A1203" })).toEqual({ action: "none" });
    expect(call({ roomParam: "a1203", projectParam: "loveit", openRoomCode: "A1203" })).toEqual({ action: "none" });
  });

  it("เปลี่ยนไปห้องอื่นใน URL → เปิดห้องใหม่ทับ", () => {
    expect(call({ roomParam: "A819-820", projectParam: "loveit", openRoomCode: "A1203" })).toMatchObject({
      action: "open",
      room: { Room: "A819-820" },
    });
  });

  it("เพิ่งคลิกเปิดห้อง (URL ยังไม่มี ?room=) ต้องไม่ถูกปิดทิ้ง", () => {
    // กับดักหลัก: ถ้าปิดทุกครั้งที่ไม่มีพารามิเตอร์ การคลิกเปิดห้องจะเด้งปิดทันที
    expect(call({ roomParam: "", previousRoomParam: "", openRoomCode: "A1203" })).toEqual({ action: "none" });
  });

  it("URL เพิ่งเปลี่ยนจากมี ?room= เป็นไม่มี (กดย้อนกลับ) → ปิดห้อง", () => {
    expect(call({ roomParam: "", previousRoomParam: "A1203", openRoomCode: "A1203" })).toEqual({ action: "close" });
  });

  it("ไม่มีห้องเปิดและไม่มีพารามิเตอร์ → ไม่ต้องทำอะไร", () => {
    expect(call({ roomParam: "", previousRoomParam: "A1203", openRoomCode: null })).toEqual({ action: "none" });
  });

  it("หาห้องไม่เจอ (ยังโหลดไม่เสร็จ หรือไม่มีสิทธิ์) → ไม่ทำอะไร ไม่ล้าง URL", () => {
    expect(call({ roomParam: "A1203", projectParam: "loveit", rooms: [] })).toEqual({ action: "none" });
    expect(call({ roomParam: "Z9999", projectParam: "loveit" })).toEqual({ action: "none" });
  });

  it("ลิงก์ที่ไม่ระบุโครงการ → หาในรายการที่ส่งมาตามแท็บที่เปิดอยู่", () => {
    expect(call({ roomParam: "PLOT 69", activeProject: "lumina" })).toMatchObject({
      action: "open",
      room: { Room: "PLOT 69" },
    });
  });
});
