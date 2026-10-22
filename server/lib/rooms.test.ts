import { describe, expect, it } from "vitest";
import type { Room as DbRoom } from "@prisma/client";
import { canonicalProjectName, disambiguateRoomCodes, isStaleHold, maskClientRoom, normalizeImportRow, normalizeStatus, parseStatus, pickProvided, planShortRoomCodes, providedFields, toClientRoom, indexTypeInfo, typeInfoFor } from "./rooms";

const dbRoom = (over: Partial<DbRoom> = {}): DbRoom => ({
  id: "r1", project: "Project LOVEIT", building: "A", floor: "1", room: "A101", status: "Booked", size: "26", sizeValue: 26, view: "",
  price: 2574000, priceTC: 2574000, priceFQ: 2886000, priceTQ: 2574000, type: "Studio", lastUpdate: new Date("2026-09-09T00:00:00Z"), note: "",
  customer: "สมชาย ใจดี", mobile: "0812345678", sale: "Anna", agency: "ABC", quota: "FQ", payment: "CASH", bookingId: "BK-1", bookingTime: new Date("2026-09-08T00:00:00Z"),
  lockedBy: "anna", lockExpires: new Date(Date.now() + 60_000), sortOrder: 0, version: 1, updatedBy: "anna",
  ...over,
} as DbRoom);

describe("canonicalProjectName", () => {
  it("merges NO ACTIVE spellings into one project name", () => {
    for (const raw of ["MARINA GOLDEN BAY VICTORIA", "MARINA GOLDEN BAY VICTORIA NO ACTIVE", "MARINA GOLDEN BAY VICTORIA- NO ACTIVE", "MARINA GOLDEN BAY VICTORIA-NO ACTVE"]) {
      expect(canonicalProjectName(raw).name).toBe("MARINA GOLDEN BAY VICTORIA");
    }
    // ชื่อย่อ / ตัวพิมพ์เล็ก → ชื่อตามแท็บของแอป
    for (const raw of ["MARINA GOLDEN BAY", "Marina Golden Bay Victoria", "marina golden bay - NO ACTIVE", "MGB"]) {
      expect(canonicalProjectName(raw).name).toBe("MARINA GOLDEN BAY VICTORIA");
    }
    expect(canonicalProjectName("OLYMPUS").name).toBe("OLYMPUS"); // โครงการอื่นคงชื่อเดิม
    expect(canonicalProjectName("CITY GARDEN TOWER").name).toBe("CITY GARDEN TOWER");
    expect(canonicalProjectName("MARINA GOLDEN BAY VICTORIA NO ACTIVE").inactive).toBe(true);
    expect(canonicalProjectName("MARINA GOLDEN BAY VICTORIA").inactive).toBe(false);
  });
});

describe("normalizeStatus", () => {
  it("maps sheet wording to system statuses", () => {
    expect(normalizeStatus("Sold")).toBe("Booked");
    expect(normalizeStatus("SOLD")).toBe("Booked");
    expect(normalizeStatus("reserved")).toBe("Reserved");
    expect(normalizeStatus("")).toBe("Available");
    expect(normalizeStatus("Waiting Payment")).toBe("Waiting Payment");
  });
});

describe("normalizeImportRow", () => {
  it("parses prices with thousands separators and derives floor from Marina room codes", () => {
    const row = normalizeImportRow({ A: "MARINA GOLDEN BAY VICTORIA NO ACTIVE", Room: "927", Status: "Sold", "Price TC": "3,200,000.00", "Price FQ": "3,500,000.00", Type: "1Bed" });
    expect(row.project).toBe("MARINA GOLDEN BAY VICTORIA");
    expect(row.room).toBe("927");
    expect(row.floor).toBe("9");
    expect(row.status).toBe("Booked");
    expect(row.priceTC).toBe(3200000);
    expect(row.priceFQ).toBe(3500000);
    expect(row.priceTQ).toBe(3200000); // เติมจากราคาที่มี
    expect(row.note).toContain("NO ACTIVE");
  });

  it("recognises LOVEIT building/floor from the room code", () => {
    const row = normalizeImportRow({ Room: "B305", Status: "Available", "Price TC": "2,000,000" });
    expect(row.project).toBe("Project LOVEIT");
    expect(row.building).toBe("B");
    expect(row.floor).toBe("3");
  });
});

describe("providedFields / pickProvided", () => {
  it("only updates columns present in the file (partial update)", () => {
    const provided = providedFields({ Room: "927", Status: "Sold", "Price TC": "1" });
    expect(provided.has("status")).toBe(true);
    expect(provided.has("priceTC")).toBe(true);
    expect(provided.has("price")).toBe(true); // ราคาหลักตามราคาโควตา
    expect(provided.has("customer")).toBe(false);
    const picked = pickProvided({ status: "Booked", priceTC: 1, customer: "x", room: "927" }, provided, ["room"]);
    expect(picked).toEqual({ status: "Booked", priceTC: 1, room: "927" });
  });

  it("นำเข้าไฟล์: ช่องตัวเลขที่ว่างแปลว่าไม่มีข้อมูล ไม่เขียนทับราคาเดิมเป็นศูนย์", () => {
    const row = { Project: "Project LOVEIT", Room: "A101", Size: "26", "Price TC": "", "Price TQ": "", "Price FQ": "2886000" };
    const provided = providedFields(row, { blankNumberMeansMissing: true });
    expect(provided.has("priceFQ")).toBe(true);
    expect(provided.has("size")).toBe(true);
    expect(provided.has("priceTC")).toBe(false);
    expect(provided.has("priceTQ")).toBe(false);
    expect(provided.has("price")).toBe(true); // ราคาหลักตามราคาโควตาที่มี
  });

  it("นำเข้าไฟล์: แถวที่มีราคาครบยังเขียนครบเหมือนเดิม", () => {
    const row = { Room: "A102", Size: "26", "Price TC": "2651220", "Price TQ": "2651220", "Price FQ": "2972580" };
    const provided = providedFields(row, { blankNumberMeansMissing: true });
    for (const f of ["size", "sizeValue", "price", "priceTC", "priceTQ", "priceFQ"]) expect(provided.has(f), f).toBe(true);
  });

  it("นำเข้าไฟล์: เลข 0 ที่พิมพ์มาจริงยังถือว่าระบุมา — ตั้งราคาเป็นศูนย์ได้ถ้าตั้งใจ", () => {
    const provided = providedFields({ Room: "A103", "Price TC": "0" }, { blankNumberMeansMissing: true });
    expect(provided.has("priceTC")).toBe(true);
  });

  it("นำเข้าไฟล์: ช่องข้อความที่ว่างยังถือว่าระบุมา — ล้างหมายเหตุ/ชื่อลูกค้าได้เหมือนเดิม", () => {
    const provided = providedFields({ Room: "A104", Note: "", Customer: "" }, { blankNumberMeansMissing: true });
    expect(provided.has("note")).toBe(true);
    expect(provided.has("customer")).toBe(true);
  });

  it("แก้ทีละห้อง (ไม่เปิดโหมด) พฤติกรรมเดิมไม่เปลี่ยน — ช่องว่างยังถือว่าระบุมา", () => {
    const provided = providedFields({ Room: "A105", "Price TC": "" });
    expect(provided.has("priceTC")).toBe(true);
  });
});

describe("toClientRoom / maskClientRoom (SEC-01)", () => {
  it("returns full customer data for logged-in users", () => {
    const full = toClientRoom(dbRoom());
    expect(full.Customer).toBe("สมชาย ใจดี");
    expect(full.Mobile).toBe("0812345678");
    expect(full.locked_by).toBe("anna");
  });

  it("strips personal and sales data for anonymous callers but keeps status/price/quota", () => {
    const pub = toClientRoom(dbRoom(), { public: true });
    expect(pub.Customer).toBe("");
    expect(pub.Mobile).toBe("");
    expect(pub.Sale).toBe("");
    expect(pub.Agency).toBe("");
    expect(pub.BookingID).toBe("");
    expect(pub.BookingTime).toBe("");
    expect(pub.Payment).toBe("");
    expect(pub.locked_by).toBeUndefined();
    expect(pub.Status).toBe("Booked");
    expect(pub.PriceFQ).toBe(2886000);
    expect(pub.Quota).toBe("FQ");
    expect(pub.Room).toBe("A101");
  });

  it("maskClientRoom is idempotent", () => {
    const once = maskClientRoom(toClientRoom(dbRoom()));
    expect(maskClientRoom(once)).toEqual(once);
  });
});

describe("disambiguateRoomCodes", () => {
  const row = (building: string, room: string, project = "OLYMPUS CITY GARDEN") => ({ project, building, room });
  it("prefixes every room of a project whose numbers repeat across buildings", () => {
    const rows = [row("APOLLO", "101"), row("APOLLO", "102"), row("BARCELON", "101"), row("CORSICA", "205"), row("DELOS", "101"), row("EDEN", "101"), row("FLORENCE", "101")];
    const r = disambiguateRoomCodes(rows);
    expect(r.rows.map((x) => x.room)).toEqual(["A101", "A102", "B101", "C205", "D101", "E101", "F101"]);
    expect(r.renamed).toHaveLength(7);
    expect(r.prefixes["OLYMPUS CITY GARDEN"]).toEqual({ APOLLO: "A", BARCELON: "B", CORSICA: "C", DELOS: "D", EDEN: "E", FLORENCE: "F" });
  });
  it("leaves projects alone when codes are already unique", () => {
    const rows = [row("MGB", "1001", "MARINA"), row("MGB", "1002", "MARINA"), row("APUS", "A101", "HARMONIA"), row("BELLA", "B101", "HARMONIA")];
    const r = disambiguateRoomCodes(rows);
    expect(r.rows.map((x) => x.room)).toEqual(["1001", "1002", "A101", "B101"]);
    expect(r.renamed).toEqual([]);
  });
  it("does not double-prefix and keeps letter-coded rooms", () => {
    const rows = [row("APOLLO", "A101"), row("APOLLO", "102"), row("BARCELON", "101"), row("BARCELON", "102"), row("BARCELON", "APL205")];
    const r = disambiguateRoomCodes(rows);
    expect(r.rows.map((x) => x.room)).toEqual(["A101", "A102", "B101", "B102", "APL205"]);
  });
  it("uses configured building codes and resolves same-initial buildings", () => {
    const rows = [row("Building A", "101"), row("Building B", "101"), row("BELLA", "101"), row("BARCELON", "101")];
    const r = disambiguateRoomCodes(rows, [{ projectName: "OLYMPUS CITY GARDEN", name: "Building A", code: "AP" }]);
    expect(r.prefixes["OLYMPUS CITY GARDEN"]).toEqual({ "Building A": "AP", "Building B": "B", BELLA: "BE", BARCELON: "BA" });
    expect(r.rows.map((x) => x.room)).toEqual(["AP101", "B101", "BE101", "BA101"]);
  });
});

describe("planShortRoomCodes", () => {
  const room = (building: string, room: string, id = `${building}-${room}`) => ({ id, project: "OLYMPUS", building, room });
  it("shortens building-name prefixes to a unique letter", () => {
    const plan = planShortRoomCodes([
      room("APOLLO", "APOLLO323"), room("APOLLO", "APOLLO324"),
      room("BARCELON", "BARCELON102"), room("CORSICA", "CORSICA101"),
      room("DELOS", "DELOS807"), room("EDEN", "EDEN105"), room("FLORENCE", "FLORENCE201"),
    ]);
    expect(plan.prefixes).toEqual({ APOLLO: "A", BARCELON: "B", CORSICA: "C", DELOS: "D", EDEN: "E", FLORENCE: "F" });
    expect(plan.renames.map((r) => `${r.from}→${r.to}`)).toEqual([
      "APOLLO323→A323", "APOLLO324→A324", "BARCELON102→B102", "CORSICA101→C101", "DELOS807→D807", "EDEN105→E105", "FLORENCE201→F201",
    ]);
    expect(plan.conflicts).toEqual([]);
  });
  it("keeps combined codes and leaves already-short codes alone", () => {
    const plan = planShortRoomCodes([room("APOLLO", "APOLLO809-810"), room("APOLLO", "A101"), room("APOLLO", "APOLLO102")]);
    expect(plan.renames.map((r) => `${r.from}→${r.to}`)).toEqual(["APOLLO809-810→A809-810", "APOLLO102→A102"]);
    expect(plan.unchanged).toBe(1);
  });
  it("accepts an explicit prefix map", () => {
    const plan = planShortRoomCodes([room("APOLLO", "APOLLO101"), room("BARCELON", "BARCELON101")], { APOLLO: "APL", BARCELON: "BCN" });
    expect(plan.prefixes).toEqual({ APOLLO: "APL", BARCELON: "BCN" });
    expect(plan.renames.map((r) => r.to)).toEqual(["APL101", "BCN101"]);
  });
  it("reports a conflict instead of overwriting an existing code", () => {
    const plan = planShortRoomCodes([room("APOLLO", "APOLLO101"), room("APOLLO", "A101")]);
    expect(plan.renames).toEqual([]);
    expect(plan.conflicts[0]).toMatchObject({ from: "APOLLO101", to: "A101", reason: "a different room already uses that code" });
  });
  it("never renames rooms whose code is not letters followed by digits", () => {
    const plan = planShortRoomCodes([room("LUMINA", "PLOT 7"), room("LUMINA", "L7")]);
    expect(plan.renames).toEqual([]);
    expect(plan.unchanged).toBe(2);
  });
});

describe("isStaleHold", () => {
  const old = new Date("2026-09-14T00:00:00Z");
  const cutoff = new Date("2026-09-14T01:00:00Z");
  const fresh = new Date("2026-09-14T02:00:00Z");
  const base = { status: "Waiting Payment", lastUpdate: old, customer: "", mobile: "", bookingId: "", lockedBy: null };

  it("ปล่อยห้องที่มีร่องรอยการจองและค้างเกินกำหนด", () => {
    expect(isStaleHold({ ...base, customer: "สมชาย" }, cutoff)).toBe(true);
    expect(isStaleHold({ ...base, mobile: "0812345678" }, cutoff)).toBe(true);
    expect(isStaleHold({ ...base, bookingId: "BK-1" }, cutoff)).toBe(true);
    expect(isStaleHold({ ...base, lockedBy: "user-1" }, cutoff)).toBe(true);
  });
  it("ไม่ปล่อยห้องที่ไม่มีร่องรอยการจอง — เป็นสถานะที่ตัวซิงก์เขียนไว้ ไม่ใช่ของค้าง", () => {
    expect(isStaleHold(base, cutoff)).toBe(false);
    expect(isStaleHold({ ...base, status: "Pending" }, cutoff)).toBe(false);
  });
  it("ไม่ปล่อยห้องที่ยังไม่เกินกำหนด", () => {
    expect(isStaleHold({ ...base, customer: "สมชาย", lastUpdate: fresh }, cutoff)).toBe(false);
  });
  it("ไม่แตะสถานะอื่น", () => {
    for (const status of ["Available", "Reserved", "Booked"]) {
      expect(isStaleHold({ ...base, status, customer: "สมชาย" }, cutoff)).toBe(false);
    }
  });
  it("รับ lastUpdate ที่เป็นสตริงได้", () => {
    expect(isStaleHold({ ...base, customer: "สมชาย", lastUpdate: old.toISOString() }, cutoff)).toBe(true);
  });
});

describe("parseStatus", () => {
  it("รับคำสถานะทุกแบบที่ระบบใช้จริง", () => {
    expect(parseStatus("Available")).toBe("Available");
    expect(parseStatus("ว่าง")).toBe("Available");
    expect(parseStatus("pending")).toBe("Pending");
    expect(parseStatus("RESERVED")).toBe("Reserved");
    expect(parseStatus("จองแล้ว")).toBe("Reserved");
    expect(parseStatus("Waiting Payment")).toBe("Waiting Payment");
    expect(parseStatus("waiting")).toBe("Waiting Payment");
    expect(parseStatus("รอชำระเงิน")).toBe("Waiting Payment");
    expect(parseStatus("Booked")).toBe("Booked");
    expect(parseStatus("SOLD")).toBe("Booked");
    expect(parseStatus("  booked  ")).toBe("Booked");
  });

  it("คืน null เมื่อคำไม่ตรงกับสถานะใดเลย — จุดสำคัญที่กัน API ล้างข้อมูลลูกค้าทิ้ง", () => {
    for (const bad of ["x", "", "   ", "Availabl", "cancel", "ยกเลิก", "0"]) {
      expect(parseStatus(bad), bad).toBeNull();
    }
    expect(parseStatus(undefined)).toBeNull();
    expect(parseStatus(null)).toBeNull();
  });

  it("normalizeStatus ยังตีความค่าที่ไม่รู้จักเป็น Available เหมือนเดิม (ใช้กับการนำเข้าไฟล์)", () => {
    expect(normalizeStatus("x")).toBe("Available");
    expect(normalizeStatus("")).toBe("Available");
    expect(normalizeStatus("SOLD")).toBe("Booked");
  });
});

describe("indexTypeInfo / typeInfoFor", () => {
  const types = [
    { name: "A · TYPE 001", imageUrl: "https://x/loveit-a1.jpg", bedrooms: 0, project: { name: "Project LOVEIT" } },
    { name: "Studio", imageUrl: "https://x/marina-studio.jpg", bedrooms: 0, project: { name: "MARINA" } },
    { name: "Studio", imageUrl: "https://x/loveit-studio.jpg", bedrooms: 0, project: { name: "Project LOVEIT" } },
    { name: "A · TYPE 009", imageUrl: "", bedrooms: 2, project: { name: "Project LOVEIT" } },
  ];

  it("หารูปของแบบห้องที่ห้องนี้ใช้", () => {
    const idx = indexTypeInfo(types);
    expect(typeInfoFor({ project: "Project LOVEIT", type: "A · TYPE 001" }, idx)?.imageUrl).toBe("https://x/loveit-a1.jpg");
  });

  it("ชื่อแบบซ้ำกันคนละโครงการต้องไม่ข้ามโครงการ", () => {
    const idx = indexTypeInfo(types);
    expect(typeInfoFor({ project: "MARINA", type: "Studio" }, idx)?.imageUrl).toBe("https://x/marina-studio.jpg");
    expect(typeInfoFor({ project: "Project LOVEIT", type: "Studio" }, idx)?.imageUrl).toBe("https://x/loveit-studio.jpg");
  });

  it("ตัวพิมพ์และช่องว่างหัวท้ายไม่ทำให้จับคู่พลาด", () => {
    const idx = indexTypeInfo(types);
    expect(typeInfoFor({ project: "  project loveit ", type: " a · TYPE 001 " }, idx)?.imageUrl).toBe("https://x/loveit-a1.jpg");
  });

  it("หาแบบห้องไม่เจอคืน null", () => {
    const idx = indexTypeInfo(types);
    expect(typeInfoFor({ project: "Project LOVEIT", type: "B · TYPE 001" }, idx)).toBeNull();
    expect(typeInfoFor({ project: "Project LOVEIT", type: "" }, idx)).toBeNull();
  });

  it("แบบที่ไม่มีรูปยังอยู่ในดัชนี เพราะยังบอกจำนวนห้องนอนได้", () => {
    const idx = indexTypeInfo(types);
    expect(typeInfoFor({ project: "Project LOVEIT", type: "A · TYPE 009" }, idx)).toEqual({ imageUrl: "", bedrooms: 2 });
  });

  it("แบบที่ไม่ได้บอกจำนวนห้องนอน คืน null ไม่ใช่ 0", () => {
    const idx = indexTypeInfo([{ name: "X", imageUrl: "", project: { name: "P" } }]);
    expect(typeInfoFor({ project: "P", type: "X" }, idx)?.bedrooms).toBeNull();
  });
});
