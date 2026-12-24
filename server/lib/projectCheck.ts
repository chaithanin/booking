import { planTypeName, type PlanReference } from "./loveitPlanData";

/**
 * ตรวจความครบถ้วนของข้อมูลโครงการเทียบกับแผ่น ROOM LAYOUT PLAN
 *
 * มีไว้เพราะเคยเชื่อว่า "นำเข้าไฟล์แล้ว" โดยไม่ได้อ่านกลับมาดู ผลคือห้อง 120 ห้อง
 * ยังเป็นขนาดเดิมอยู่หลายวันโดยไม่มีอะไรเตือน และลูกค้าเห็นขนาดผิดตลอดเวลานั้น
 *
 * ตรรกะอยู่ฝั่งเซิร์ฟเวอร์ที่เดียว ทั้งปุ่มในหน้าเว็บและสคริปต์ที่สั่งรันเองเรียกตัวนี้
 * จะได้ไม่มีสองชุดที่ค่อยๆ ต่างกันไปเอง
 */

export interface CheckRoom {
  Room?: unknown;
  Building?: unknown;
  Floor?: unknown;
  Type?: unknown;
  Status?: unknown;
  SizeValue?: unknown;
  Size?: unknown;
}

export interface CheckType {
  name?: unknown;
  sqm?: unknown;
  bedrooms?: unknown;
  bathrooms?: unknown;
  standardPrice?: unknown;
  imageUrl?: unknown;
}

export interface CheckItem {
  key: string;
  name: string;
  ok: boolean;
  detail: string;
  /** รายการที่ไม่ผ่าน — ตัดให้สั้นพอแสดงบนจอ */
  items: string[];
}

/** ห้องที่ข้อมูลขัดกัน พร้อมเหตุผล — เอาไปขึ้นธงเตือนในตารางห้องได้ */
export interface ProblemRoom {
  room: string;
  building: string;
  reason: string;
}

export interface ProjectCheckResult {
  checks: CheckItem[];
  problems: number;
  problemRooms: ProblemRoom[];
  counted: { rooms: number; types: number; planTypes: number };
}

const MAX_ITEMS = 25;
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown): string => String(v ?? "").trim();
const key = (v: unknown): string => text(v).replace(/\s+/g, " ").toUpperCase();
const isLobby = (r: CheckRoom): boolean => /^(lobby|robby)$/i.test(text(r?.Type));
const suffixOf = (code: unknown): string => text(code).slice(-2).toUpperCase();
const sizeOf = (r: CheckRoom): number => {
  const v = num(r?.SizeValue);
  return v > 0 ? Math.round(v) : Math.round(num(r?.Size));
};

/** lang = ภาษาของข้อความผลตรวจ (ค่าเริ่มต้นไทย — หน้าเว็บส่ง en มาตอนเลือก EN) */
export function checkProject(rooms: CheckRoom[], types: CheckType[], plan: PlanReference | null, lang: "th" | "en" = "th"): ProjectCheckResult {
  const L = (th: string, en: string) => (lang === "en" ? en : th);
  const roomList = (Array.isArray(rooms) ? rooms : []).filter((r) => !isLobby(r));
  const typeList = Array.isArray(types) ? types : [];
  const checks: CheckItem[] = [];
  const problemRooms: ProblemRoom[] = [];
  const add = (k: string, name: string, ok: boolean, detail: string, items: string[] = []) =>
    checks.push({ key: k, name, ok, detail, items: items.slice(0, MAX_ITEMS) });

  // ขนาดบนแผ่นของแต่ละแบบ — "A · TYPE 001" → 26
  const planSqm = new Map<string, number>();
  // จำนวนห้องนอนบนแผ่น — หน้าจองใช้ตัวเลขนี้กรองและค้นหา เพราะชื่อแบบห้อง ("A · TYPE 009") ไม่บอกแล้ว
  const planBedrooms = new Map<string, number>();
  for (const t of plan?.types ?? []) {
    const name = key(planTypeName(t.building, t.type));
    planSqm.set(name, Math.round(num(t.sqm)));
    if (t.bedrooms !== undefined && t.bedrooms !== null) planBedrooms.set(name, Math.trunc(num(t.bedrooms)));
  }

  /** แบบที่ผังกำหนดให้ห้องนี้ — "" เมื่อไม่มีแผ่นหรือไม่มีตำแหน่งนี้ในผัง */
  const plannedTypeOf = (r: CheckRoom): string => {
    const b = text(r?.Building).toUpperCase();
    const named = plan?.suffixMap?.[b]?.[suffixOf(r?.Room)];
    return named ? planTypeName(b, named) : "";
  };

  // 1. ขนาดห้องตรงแผ่น
  if (plan) {
    const wrong: string[] = [];
    let same = 0;
    for (const r of roomList) {
      const want = planSqm.get(key(plannedTypeOf(r)));
      if (want === undefined) continue;
      const got = sizeOf(r);
      if (got === want) { same++; continue; }
      wrong.push(`${text(r.Room)} ${got || "—"} → ${want}`);
      problemRooms.push({ room: text(r.Room), building: text(r.Building), reason: L(`ขนาด ${got || "—"} ตร.ม. แต่แผ่นว่า ${want}`, `Size ${got || "—"} sqm but the plan says ${want}`) });
    }
    add("roomSize", L("ขนาดห้องตรงแผ่น", "Unit sizes match the plan"), wrong.length === 0, L(`ตรง ${same} ห้อง · ยังไม่ตรง ${wrong.length} ห้อง`, `${same} match · ${wrong.length} do not match`), wrong);
  } else {
    add("roomSize", L("ขนาดห้องตรงแผ่น", "Unit sizes match the plan"), true, L("โครงการนี้ยังไม่มีแผ่นอ้างอิงในระบบ จึงข้ามข้อนี้", "This project has no reference plan in the system, so this check is skipped"));
  }

  // 2. ทุกห้องผูกกับแบบห้องที่มีอยู่จริง
  const typeNames = new Set(typeList.map((t) => key(t.name)));
  const orphan: string[] = [];
  for (const r of roomList) {
    if (typeNames.has(key(r.Type))) continue;
    orphan.push(`${text(r.Room)} → "${text(r.Type) || L("(ว่าง)", "(empty)")}"`);
    problemRooms.push({ room: text(r.Room), building: text(r.Building), reason: L(`ประเภท "${text(r.Type) || "(ว่าง)"}" ไม่มีแม่แบบ`, `Type "${text(r.Type) || "(empty)"}" has no template`) });
  }
  add("roomTemplate", L("ห้องผูกกับแบบห้องที่มีอยู่จริง", "Units are linked to existing room types"), orphan.length === 0, L(`หลุดจากแม่แบบ ${orphan.length} ห้อง`, `${orphan.length} unit(s) have no matching template`), orphan);

  // 3. ห้องผูกตรงกับแบบที่ผังกำหนด — ต่างจากข้อ 2 ตรงที่แบบมีอยู่จริงแต่เป็นคนละแบบ
  if (plan) {
    const wrongType: string[] = [];
    for (const r of roomList) {
      const want = plannedTypeOf(r);
      if (!want || key(r.Type) === key(want)) continue;
      wrongType.push(L(`${text(r.Room)} เป็น "${text(r.Type)}" แต่ผังว่า ${want}`, `${text(r.Room)} is "${text(r.Type)}" but the plan says ${want}`));
      problemRooms.push({ room: text(r.Room), building: text(r.Building), reason: L(`ผังว่า ${want} แต่ผูกไว้เป็น "${text(r.Type)}"`, `The plan says ${want} but it is linked to "${text(r.Type)}"`) });
    }
    add("roomTypeMatchesPlan", L("ห้องผูกตรงกับแบบที่ผังกำหนด", "Units use the room type set by the plan"), wrongType.length === 0, L(`ไม่ตรงผัง ${wrongType.length} ห้อง`, `${wrongType.length} unit(s) differ from the plan`), wrongType);
  } else {
    add("roomTypeMatchesPlan", L("ห้องผูกตรงกับแบบที่ผังกำหนด", "Units use the room type set by the plan"), true, L("โครงการนี้ยังไม่มีแผ่นอ้างอิงในระบบ จึงข้ามข้อนี้", "This project has no reference plan in the system, so this check is skipped"));
  }

  // 4–7. ข้อมูลของแม่แบบ
  const badSize: string[] = [];
  const badBedrooms: string[] = [];
  const noPrice: string[] = [];
  const noBath: string[] = [];
  const noImage: string[] = [];
  for (const t of typeList) {
    const want = planSqm.get(key(t.name));
    if (want !== undefined && Math.round(num(t.sqm)) !== want) badSize.push(`${text(t.name)} ${num(t.sqm)} ≠ ${L("แผ่น", "plan")} ${want}`);
    const wantBed = planBedrooms.get(key(t.name));
    if (wantBed !== undefined && Math.trunc(num(t.bedrooms)) !== wantBed) badBedrooms.push(`${text(t.name)} ${num(t.bedrooms)} ${L("นอน", "BR")} ≠ ${L("แผ่น", "plan")} ${wantBed}`);
    if (!(num(t.standardPrice) > 0)) noPrice.push(text(t.name));
    if (!(num(t.bathrooms) > 0)) noBath.push(text(t.name));
    if (!text(t.imageUrl)) noImage.push(text(t.name));
  }
  add("typeSize", L("ขนาดของแบบห้องตรงแผ่น", "Room type sizes match the plan"), badSize.length === 0, L(`ไม่ตรง ${badSize.length} แบบ`, `${badSize.length} type(s) do not match`), badSize);
  // ตัวกรอง Studio / 1 Bedroom / 2 Bedroom กับช่องค้นหาของหน้าจองอ่านจากเลขนี้
  // เลขผิดหรือเป็น 0 ทั้งที่ไม่ใช่สตูดิโอ = เลือกตัวกรองแล้วห้องหายไปเฉยๆ โดยไม่มีอะไรเตือน
  add("typeBedrooms", L("จำนวนห้องนอนของแบบห้องตรงแผ่น", "Room type bedroom counts match the plan"), badBedrooms.length === 0, L(`ไม่ตรง ${badBedrooms.length} แบบ`, `${badBedrooms.length} type(s) do not match`), badBedrooms);
  add("typePrice", L("แบบห้องมีราคา", "Room types have a price"), noPrice.length === 0, L(`ยังไม่มีราคา ${noPrice.length} แบบ`, `${noPrice.length} type(s) have no price`), noPrice);
  add("typeBathrooms", L("แบบห้องมีจำนวนห้องน้ำ", "Room types have a bathroom count"), noBath.length === 0, L(`ยังไม่กรอก ${noBath.length} แบบ`, `${noBath.length} type(s) not filled in`), noBath);
  // แบบที่ไม่มีรูปจะตกไปใช้ตารางรูปที่ฝังไว้ในโค้ด ซึ่งอิงเลขแบบชุดเก่าและบางตำแหน่งชี้ผิดแบบ
  // หน้าจองจึงแสดงผังของอีกแบบหนึ่งให้ลูกค้าดู โดยไม่มีอะไรบอกว่าผิด
  add("typeImage", L("แบบห้องมีรูป", "Room types have an image"), noImage.length === 0, L(`ยังไม่มีรูป ${noImage.length} แบบ`, `${noImage.length} type(s) have no image`), noImage);

  // 7. แบบห้องที่ไม่มีห้องไหนใช้ — ค้างอยู่เฉยๆ ทำให้หน้าจัดการรกและเลือกผิดได้
  const used = new Set(roomList.map((r) => key(r.Type)));
  const idle = typeList.filter((t) => !used.has(key(t.name))).map((t) => text(t.name));
  add("typeUsed", L("ทุกแบบห้องมีห้องใช้", "Every room type is used by a unit"), idle.length === 0, L(`ไม่มีห้องใช้ ${idle.length} แบบ`, `${idle.length} type(s) are unused`), idle);

  // 8. รหัสห้องผิดรูป — ห้องผีจาก Generate units ด้วย prefix ผิด (A0101 แทน A101)
  const lengths = new Map<string, Map<number, number>>();
  for (const r of roomList) {
    const b = text(r.Building).toUpperCase();
    const len = text(r.Room).length;
    if (!lengths.has(b)) lengths.set(b, new Map());
    const m = lengths.get(b)!;
    m.set(len, (m.get(len) ?? 0) + 1);
  }
  const odd: string[] = [];
  for (const [b, m] of lengths) {
    if (m.size < 2) continue;
    const common = [...m].sort((x, y) => y[1] - x[1])[0][0];
    for (const [len, n] of m) {
      if (len === common) continue;
      odd.push(L(`ตึก ${b}: ${n} ห้องรหัสยาว ${len} ตัว (ส่วนใหญ่ยาว ${common})`, `Building ${b}: ${n} unit(s) with ${len}-character codes (most have ${common})`));
      for (const r of roomList) {
        if (text(r.Building).toUpperCase() === b && text(r.Room).length === len) {
          problemRooms.push({ room: text(r.Room), building: b, reason: L(`รหัสห้องยาว ${len} ตัว ต่างจากห้องอื่นในตึก (${common})`, `Unit code is ${len} characters, unlike other units in the building (${common})`) });
        }
      }
    }
  }
  add("roomCodeShape", L("รหัสห้องยาวเท่ากันทั้งตึก", "Unit codes have the same length across a building"), odd.length === 0, L(`ผิดรูป ${odd.length} กลุ่ม`, `${odd.length} malformed group(s)`), odd);

  return {
    checks,
    problems: checks.filter((c) => !c.ok).length,
    problemRooms,
    counted: { rooms: roomList.length, types: typeList.length, planTypes: plan?.types.length ?? 0 },
  };
}
