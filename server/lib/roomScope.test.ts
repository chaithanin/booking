import { describe, expect, it } from "vitest";
import { filterRoomsByUserPermission } from "../../src/services/userPermission";
import type { Room as SrcRoom } from "../../src/types";
import { roomInAgencyScope, roomInUserScope, scopeRooms, type AgencyScope, type ProjectScope } from "./roomScope";
import type { ClientRoom } from "./rooms";

const room = (o: Partial<ClientRoom>): ClientRoom => ({
  Project: "Project LOVEIT", Building: "A", Floor: "1", Room: "A101", Status: "Available", Size: "26", SizeValue: 26,
  View: "", Price: 0, PriceTC: 0, PriceFQ: 0, PriceTQ: 0, Type: "1Bed", Quota: "", Payment: "", Customer: "", Mobile: "",
  Sale: "", Agency: "", Note: "", BookingID: "", BookingTime: "", LastUpdate: "", Direction: "", ImageUrl: "", ...o,
} as ClientRoom);

const scope = (over: Partial<Parameters<typeof scopeRooms>[1]> = {}) => ({
  isAdmin: false, isAgency: false, projects: null, agencyScopes: [], canSeeCustomer: true, ...over,
});

describe("roomInUserScope", () => {
  it("ไม่ได้ตั้งสิทธิ์ไว้ = เห็นได้ (ค่าเริ่มต้นผ่อนปรน เหมือนฝั่ง client)", () => {
    expect(roomInUserScope(room({}), null)).toBe(true);
    expect(roomInUserScope(room({}), {})).toBe(true);
  });

  it("ปิดโครงการ = ไม่เห็น, ปิดตึก = ไม่เห็นเฉพาะตึกนั้น", () => {
    const cfg: Record<string, ProjectScope> = { loveit: { enabled: true, buildings: { C: false } }, marina: { enabled: false } };
    expect(roomInUserScope(room({ Building: "A" }), cfg)).toBe(true);
    expect(roomInUserScope(room({ Building: "C" }), cfg)).toBe(false);
    expect(roomInUserScope(room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" }), cfg)).toBe(false);
    // โครงการที่ไม่ได้ตั้งค่าไว้ยังเห็นได้
    expect(roomInUserScope(room({ Project: "HARMONIA CITY GARDEN", Building: "APUS", Room: "A101" }), cfg)).toBe(true);
  });

  it("ให้ผลตรงกับ filterRoomsByUserPermission ฝั่ง client — ผู้ใช้เดิมต้องเห็นเท่าเดิม", () => {
    const rooms = [
      room({ Building: "A", Room: "A301" }),
      room({ Building: "C", Room: "C301" }),
      room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" }),
      room({ Project: "HARMONIA CITY GARDEN", Building: "APUS", Room: "A101" }),
    ];
    const cfg = { user_id: "u", functions: {}, projects: { loveit: { enabled: true, buildings: { C: false } }, marina: { enabled: false, buildings: {} } } };
    const fromClient = filterRoomsByUserPermission(rooms as unknown as SrcRoom[], cfg, "ALL").map((r) => r.Room);
    const fromServer = scopeRooms(rooms, scope({ projects: cfg.projects })).map((r) => r.Room);
    expect(fromServer).toEqual(fromClient);
    expect(fromServer).toEqual(["A301", "A101"]);
  });
});

describe("roomInAgencyScope", () => {
  const active = (over: Partial<AgencyScope> = {}): AgencyScope => ({ projectId: "loveit", status: "active", unitVisibility: { mode: "ALL" }, ...over });

  it("ไม่มีสิทธิ์โครงการนั้น หรือสิทธิ์ถูกปิด = ไม่เห็น", () => {
    expect(roomInAgencyScope(room({}), [])).toBe(false);
    expect(roomInAgencyScope(room({}), [active({ status: "disabled" })])).toBe(false);
    expect(roomInAgencyScope(room({}), [active()])).toBe(true);
  });

  it("AVAILABLE_ONLY เห็นเฉพาะห้องว่าง", () => {
    const s = [active({ unitVisibility: { mode: "AVAILABLE_ONLY" } })];
    expect(roomInAgencyScope(room({ Status: "Available" }), s)).toBe(true);
    expect(roomInAgencyScope(room({ Status: "Booked" }), s)).toBe(false);
  });

  it("EXCLUDE_VIP ซ่อนห้องที่หมายเหตุมี vip หรือ hold", () => {
    const s = [active({ unitVisibility: { mode: "EXCLUDE_VIP" } })];
    expect(roomInAgencyScope(room({ Note: "VIP customer" }), s)).toBe(false);
    expect(roomInAgencyScope(room({ Note: "on hold" }), s)).toBe(false);
    expect(roomInAgencyScope(room({ Note: "corner unit" }), s)).toBe(true);
  });

  it("กรองตามตึก ชั้น และประเภทห้อง", () => {
    expect(roomInAgencyScope(room({ Building: "A" }), [active({ unitVisibility: { allowedBuildings: ["B"] } })])).toBe(false);
    expect(roomInAgencyScope(room({ Building: "A" }), [active({ unitVisibility: { allowedBuildings: ["a"] } })])).toBe(true);
    expect(roomInAgencyScope(room({ Building: "BUILDING A" }), [active({ unitVisibility: { allowedBuildings: ["A"] } })])).toBe(true);
    expect(roomInAgencyScope(room({ Floor: "1" }), [active({ unitVisibility: { allowedFloors: ["2"] } })])).toBe(false);
    expect(roomInAgencyScope(room({ Type: "1Bed" }), [active({ unitVisibility: { allowedTypes: ["studio"] } })])).toBe(false);
    expect(roomInAgencyScope(room({ Type: "Studio Plus" }), [active({ unitVisibility: { allowedTypes: ["studio"] } })])).toBe(true);
  });
});

describe("scopeRooms", () => {
  it("Admin เห็นทุกห้อง แม้สิทธิ์โครงการจะปิดไว้", () => {
    const rooms = [room({ Building: "C" }), room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" })];
    const cfg: Record<string, ProjectScope> = { loveit: { buildings: { C: false } }, marina: { enabled: false } };
    expect(scopeRooms(rooms, scope({ isAdmin: true, projects: cfg }))).toHaveLength(2);
    expect(scopeRooms(rooms, scope({ projects: cfg }))).toHaveLength(0);
  });

  it("ไม่มี customer.view = ปิดชื่อ เบอร์ เซลส์ เอเจนซี่ และเลขที่จอง", () => {
    const filled = room({ Customer: "สมชาย", Mobile: "+66812345678", Sale: "Anna", Agency: "RisingStar", BookingID: "BK-1", Payment: "deposit" });
    const [open] = scopeRooms([filled], scope({ canSeeCustomer: true }));
    expect(open.Customer).toBe("สมชาย");
    const [masked] = scopeRooms([filled], scope({ canSeeCustomer: false }));
    expect(masked).toMatchObject({ Customer: "", Mobile: "", Sale: "", Agency: "", BookingID: "", Payment: "" });
    // ข้อมูลที่ไม่ใช่ของลูกค้ายังอยู่ครบ
    expect(masked.Room).toBe("A101");
    expect(masked.Status).toBe("Available");
  });

  it("เอเจนซี่ถูกกรองทั้งสิทธิ์ผู้ใช้และขอบเขตเอเจนซี่", () => {
    const rooms = [room({ Room: "A101" }), room({ Building: "B", Room: "B101" })];
    const opts = scope({ isAgency: true, agencyScopes: [{ projectId: "loveit", status: "active", unitVisibility: { allowedBuildings: ["A"] } }] });
    expect(scopeRooms(rooms, opts).map((r) => r.Room)).toEqual(["A101"]);
  });
});

describe("scopeRooms — ราคาห้องที่ไม่ว่าง", () => {
  const priced = (Status: string) => room({ Room: `X-${Status}`, Status, Price: 3_000_000, PriceTC: 2_900_000, PriceTQ: 2_950_000, PriceFQ: 3_100_000 });
  const all = ["Available", "Reserved", "Pending", "Waiting Payment", "Booked"].map(priced);

  it("ผู้ใช้ทั่วไป: ห้องว่างเห็นราคาครบ ห้องอื่นทุกสถานะราคาเป็น 0", () => {
    const out = scopeRooms(all, scope({ canSeeUnavailablePrices: false }));
    const avail = out.find((r) => r.Status === "Available")!;
    expect([avail.Price, avail.PriceTC, avail.PriceTQ, avail.PriceFQ]).toEqual([3_000_000, 2_900_000, 2_950_000, 3_100_000]);
    for (const r of out.filter((x) => x.Status !== "Available")) {
      expect([r.Price, r.PriceTC, r.PriceTQ, r.PriceFQ], r.Status).toEqual([0, 0, 0, 0]);
    }
    expect(out).toHaveLength(5); // ไม่ได้ตัดห้องทิ้ง แค่ซ่อนราคา — สถานะและโควตายังอยู่
  });

  it("ห้องกลับเป็น Available แล้วราคากลับมาเอง และต้นฉบับไม่ถูกแก้", () => {
    const reserved = priced("Reserved");
    expect(scopeRooms([reserved], scope({ canSeeUnavailablePrices: false }))[0].PriceFQ).toBe(0);
    expect(reserved.PriceFQ).toBe(3_100_000); // ไม่แก้ object เดิม
    expect(scopeRooms([{ ...reserved, Status: "Available" }], scope({ canSeeUnavailablePrices: false }))[0].PriceFQ).toBe(3_100_000);
  });

  it("ผู้ที่มีสิทธิ์ (หรือผู้เรียกเดิมที่ไม่ส่งค่า) เห็นราคาทุกสถานะเหมือนเดิม", () => {
    for (const opts of [scope({ canSeeUnavailablePrices: true }), scope()]) {
      const out = scopeRooms(all, opts);
      for (const r of out) expect(r.PriceFQ, r.Status).toBe(3_100_000);
    }
  });

  it("ใช้ร่วมกับการปิดข้อมูลลูกค้าได้ — ปิดทั้งสองอย่างพร้อมกัน", () => {
    const r = scopeRooms([{ ...priced("Booked"), Customer: "คุณเอ" }], scope({ canSeeUnavailablePrices: false, canSeeCustomer: false }))[0];
    expect(r.Customer).toBe("");
    expect(r.PriceTC).toBe(0);
  });
});
