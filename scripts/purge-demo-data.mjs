#!/usr/bin/env node
// ค้นหาและลบข้อมูล Demo ออกจากฐานข้อมูล
//
// ใช้งาน (ต้องมี DATABASE_URL):
//   node scripts/purge-demo-data.mjs                  → สแกนอย่างเดียว ไม่ลบอะไร (ค่าเริ่มต้น)
//   node scripts/purge-demo-data.mjs --term ทดสอบ     → เปลี่ยนคำค้น (ค่าเริ่มต้น "demo")
//   node scripts/purge-demo-data.mjs --project "Demo Project"  → จำกัดเฉพาะโครงการที่ระบุ (ชื่อเป๊ะ)
//   CONFIRM=DELETE-DEMO node scripts/purge-demo-data.mjs --apply   → ลบจริง
//
// ค่าเริ่มต้นคือ "สแกนอย่างเดียว" เสมอ ต้องใส่ทั้ง --apply และ CONFIRM=DELETE-DEMO ถึงจะลบ
// ดูรายงานให้ครบก่อนว่าตรงกับที่ตั้งใจจะลบจริง ๆ แล้วค่อยลบ
import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const TERM = opt("term", "demo");
const ONLY_PROJECT = opt("project", "");
const APPLY = args.includes("--apply");
const CONFIRMED = process.env.CONFIRM === "DELETE-DEMO";
const SAMPLE = Number(opt("sample", "10"));

const prisma = new PrismaClient();
const like = { contains: TERM, mode: "insensitive" };
/** เงื่อนไข "ฟิลด์ใดฟิลด์หนึ่งมีคำค้น" — ถ้าระบุ --project ให้ใช้ชื่อโครงการเป๊ะ ๆ แทน */
const anyOf = (fields) => (ONLY_PROJECT ? { project: ONLY_PROJECT } : { OR: fields.map((f) => ({ [f]: like })) });

const fmt = (n) => String(n).padStart(6, " ");
const short = (o, keys) => keys.map((k) => `${k}=${JSON.stringify(o[k])}`).join(" ");

async function scan() {
  const found = {};
  const show = async (label, rows, keys) => {
    found[label] = rows;
    console.log(`${fmt(rows.length)}  ${label}`);
    for (const r of rows.slice(0, SAMPLE)) console.log(`          · ${short(r, keys)}`);
    if (rows.length > SAMPLE) console.log(`          … อีก ${rows.length - SAMPLE} รายการ`);
  };

  console.log(`\nคำค้น: "${TERM}"${ONLY_PROJECT ? `  ·  จำกัดเฉพาะโครงการ "${ONLY_PROJECT}"` : ""}  (ไม่สนตัวพิมพ์เล็ก/ใหญ่)\n`);

  const projects = await prisma.project.findMany({
    where: ONLY_PROJECT ? { name: ONLY_PROJECT } : { OR: ["name", "code", "developer", "description"].map((f) => ({ [f]: like })) },
    select: { id: true, name: true, code: true, status: true },
  });
  await show("Project (ลบแล้ว Building/Floor/FloorPlan/RoomType หายตาม)", projects, ["name", "code", "status"]);

  const projectNames = projects.map((p) => p.name);
  // ห้อง: เข้าข่ายถ้าอยู่ในโครงการที่เจอ หรือมีคำค้นในฟิลด์ข้อความของตัวเอง
  const roomWhere = ONLY_PROJECT
    ? { project: ONLY_PROJECT }
    : { OR: [{ project: { in: projectNames } }, ...["project", "building", "room", "customer", "sale", "agency", "note", "type"].map((f) => ({ [f]: like }))] };
  const rooms = await prisma.room.findMany({ where: roomWhere, select: { id: true, project: true, building: true, room: true, status: true, customer: true } });
  await show("Room (ลบแล้ว RoomAudit/BookingLog หายตาม)", rooms, ["project", "building", "room", "status", "customer"]);

  const quotations = await prisma.quotation.findMany({
    where: ONLY_PROJECT ? { project: ONLY_PROJECT } : { OR: [{ project: { in: projectNames } }, ...["project", "quotationNo", "agency", "contactName", "salesPerson", "unit", "remark", "createdBy"].map((f) => ({ [f]: like }))] },
    select: { id: true, quotationNo: true, project: true, contactName: true, status: true },
  });
  await show("Quotation", quotations, ["quotationNo", "project", "contactName", "status"]);

  const roomDetails = await prisma.roomDetail.findMany({ where: ONLY_PROJECT ? { key: { startsWith: `${ONLY_PROJECT}_` } } : { key: like }, select: { key: true } });
  await show("RoomDetail (รูป/คำอธิบายห้อง)", roomDetails, ["key"]);

  // ตารางที่ไม่ผูกกับโครงการ — ข้ามเมื่อจำกัดด้วย --project
  let users = [], templates = [], agencyPerms = [], keys = [], qRequests = [];
  if (!ONLY_PROJECT) {
    users = await prisma.user.findMany({ where: { OR: [{ id: like }, { name: like }] }, select: { id: true, name: true, isAdmin: true, isAgency: true } });
    await show("User (ลบแล้ว UserPermission หายตาม)", users, ["id", "name", "isAdmin", "isAgency"]);

    templates = await prisma.permissionTemplate.findMany({ where: { OR: [{ name: like }, { description: like }] }, select: { id: true, name: true } });
    await show("PermissionTemplate (template ที่สร้างเอง)", templates, ["name"]);

    agencyPerms = await prisma.agencyPermission.findMany({ where: { OR: [{ agencyId: like }, { projectId: like }] }, select: { id: true, agencyId: true, projectId: true } });
    await show("AgencyPermission", agencyPerms, ["agencyId", "projectId"]);

    keys = await prisma.integrationKey.findMany({ where: { name: like }, select: { id: true, name: true, prefix: true, enabled: true } });
    await show("IntegrationKey (API key)", keys, ["name", "prefix", "enabled"]);

    const allRequests = await prisma.quotationRequest.findMany({ select: { id: true, status: true, data: true } });
    qRequests = allRequests.filter((r) => JSON.stringify(r.data ?? {}).toLowerCase().includes(TERM.toLowerCase()));
    await show("QuotationRequest (คำขอใบเสนอราคาที่รออนุมัติ)", qRequests, ["id", "status"]);
  }

  const total = projects.length + rooms.length + quotations.length + roomDetails.length + users.length + templates.length + agencyPerms.length + keys.length + qRequests.length;
  console.log(`\nรวมทั้งหมด ${total} รายการ (ยังไม่นับ RoomAudit/BookingLog/Building/Floor ที่จะหายตามแบบ cascade)\n`);
  return { projects, rooms, quotations, roomDetails, users, templates, agencyPerms, keys, qRequests, total };
}

async function purge(f) {
  console.log("กำลังลบ…\n");
  const done = [];
  const run = async (label, fn) => { const n = await fn(); done.push(`${fmt(n)}  ${label}`); };

  // ลบลูกก่อนแม่ ยกเว้นที่ผูก cascade ไว้แล้ว (RoomAudit/BookingLog ตาม Room, Building/Floor/FloorPlan/RoomType ตาม Project)
  await run("Quotation", async () => (await prisma.quotation.deleteMany({ where: { id: { in: f.quotations.map((r) => r.id) } } })).count);
  await run("QuotationRequest", async () => (await prisma.quotationRequest.deleteMany({ where: { id: { in: f.qRequests.map((r) => r.id) } } })).count);
  await run("RoomDetail", async () => (await prisma.roomDetail.deleteMany({ where: { key: { in: f.roomDetails.map((r) => r.key) } } })).count);
  await run("Room (+RoomAudit/BookingLog)", async () => (await prisma.room.deleteMany({ where: { id: { in: f.rooms.map((r) => r.id) } } })).count);
  await run("Project (+Building/Floor/FloorPlan/RoomType)", async () => (await prisma.project.deleteMany({ where: { id: { in: f.projects.map((r) => r.id) } } })).count);
  await run("AgencyPermission", async () => (await prisma.agencyPermission.deleteMany({ where: { id: { in: f.agencyPerms.map((r) => r.id) } } })).count);
  await run("PermissionTemplate", async () => (await prisma.permissionTemplate.deleteMany({ where: { id: { in: f.templates.map((r) => r.id) } } })).count);
  await run("IntegrationKey", async () => (await prisma.integrationKey.deleteMany({ where: { id: { in: f.keys.map((r) => r.id) } } })).count);
  await run("User (+UserPermission)", async () => (await prisma.user.deleteMany({ where: { id: { in: f.users.map((r) => r.id) } } })).count);

  console.log(done.join("\n"));
  console.log("\nลบเรียบร้อย — รันสแกนซ้ำเพื่อยืนยันว่าเหลือ 0 รายการ\n");
}

const found = await scan();

if (!APPLY) {
  console.log("โหมดสแกนอย่างเดียว ยังไม่ลบอะไร");
  if (found.total) console.log(`ถ้ารายการข้างบนถูกต้องแล้ว ลบด้วย:\n\n  CONFIRM=DELETE-DEMO node scripts/purge-demo-data.mjs${TERM !== "demo" ? ` --term ${TERM}` : ""}${ONLY_PROJECT ? ` --project "${ONLY_PROJECT}"` : ""} --apply\n`);
} else if (!CONFIRMED) {
  console.error("ต้องตั้ง CONFIRM=DELETE-DEMO ด้วยถึงจะลบได้ — ยังไม่ลบอะไร");
  process.exitCode = 1;
} else if (!found.total) {
  console.log("ไม่พบข้อมูลที่ตรงกับคำค้น ไม่มีอะไรให้ลบ");
} else {
  await purge(found);
}

await prisma.$disconnect();
