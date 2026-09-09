// ผู้ใช้เริ่มต้น + ข้อมูลห้องตัวอย่าง — รันด้วย `npm run db:seed`
// ข้อมูลห้องจริงให้นำเข้าด้วย `npm run import:rooms -- <ไฟล์ .csv/.json>` (ดู docs/deploy-gcp.md)
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "admin1234";
const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || "123456";

// รายชื่อผู้ใช้ตามระบบเดิม (รหัสผ่านเริ่มต้น STAFF_PASSWORD — เปลี่ยนได้ที่ User Management)
const USERS = [
  { id: "admin", name: "Admin", isAdmin: true, password: ADMIN_PASSWORD },
  { id: "risingstar", name: "risingstar", isAgency: true },
  { id: "lennie", name: "Lennie" },
  { id: "oleng", name: "Oleng" },
  { id: "anna", name: "Anna" },
  { id: "taya", name: "Taya" },
  { id: "park", name: "Park" },
  { id: "dee", name: "Dee" },
  { id: "daniel", name: "Daniel" },
  { id: "manali", name: "Manali" },
  { id: "moonoy", name: "Moonoy" },
  { id: "oleg", name: "Oleg" },
  { id: "harry", name: "Harry" },
  { id: "acc", name: "acc", isAdmin: true, isAgency: true },
];

const FULL_ROLES = ["view", "create_quotation", "download", "reserve", "create_lead", "view_promotion", "upload_documents"];

// เลขห้องต่อชั้นของ LOVEIT ตามแผนผังในระบบ (ตรงกับพิกัดใน src/constants.ts)
const LOVEIT_UNITS = {
  A: { 1: ["01", "02", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24"], 2: ["01", "02", "03", "04", "05", "06", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24"], std: Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, "0")) },
  B: { 1: ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "24", "25"], 2: ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "20", "21", "22", "23", "24", "25"], std: Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(2, "0")) },
  C: { std: Array.from({ length: 22 }, (_, i) => String(i + 1).padStart(2, "0")) },
  D: { std: Array.from({ length: 23 }, (_, i) => String(i + 1).padStart(2, "0")) },
};

function loveitType(suffix) {
  const n = Number(suffix);
  if (n % 7 === 0) return "2Beds";
  if (n % 5 === 0) return "Studio";
  return "1Bed";
}

function sampleRooms() {
  const rooms = [];
  let order = 0;
  for (const [building, cfg] of Object.entries(LOVEIT_UNITS)) {
    for (let floor = 1; floor <= 8; floor++) {
      const suffixes = cfg[floor] || cfg.std;
      for (const suffix of suffixes) {
        const type = loveitType(suffix);
        const size = type === "Studio" ? 28 : type === "2Beds" ? 62 : 35;
        const base = (type === "Studio" ? 1990000 : type === "2Beds" ? 4990000 : 2890000) + (floor - 1) * 50000;
        rooms.push({
          project: "Project LOVEIT",
          building,
          floor: String(floor),
          room: `${building}${floor}${suffix}`,
          status: "Available",
          size: `${size}`,
          sizeValue: size,
          view: floor >= 5 ? "Sea View" : "Pool View",
          price: base,
          priceTC: base,
          priceTQ: base,
          priceFQ: Math.round(base * 1.08),
          type,
          sortOrder: order++,
        });
      }
    }
  }
  const houseIds = [...Array.from({ length: 29 }, (_, i) => i + 1), 62, 63, 64, 65, 66, 67, 68, 69];
  for (const n of houseIds) {
    const type = n % 3 === 0 ? "COSMICA" : n % 2 === 0 ? "AUPHORIA" : "BLISS";
    const size = type === "COSMICA" ? 220 : type === "AUPHORIA" ? 180 : 150;
    const price = type === "COSMICA" ? 8900000 : type === "AUPHORIA" ? 6900000 : 5500000;
    rooms.push({
      project: "Project LUMINA",
      building: "LUMINA",
      floor: "1",
      room: `L${n}`,
      status: "Available",
      size: `${size}`,
      sizeValue: size,
      view: "Garden",
      price,
      priceTC: price,
      priceTQ: price,
      priceFQ: price,
      type,
      sortOrder: order++,
    });
  }
  return rooms;
}

async function main() {
  for (const u of USERS) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: { name: u.name, isAdmin: !!u.isAdmin, isAgency: !!u.isAgency },
      create: { id: u.id, name: u.name, isAdmin: !!u.isAdmin, isAgency: !!u.isAgency, passwordHash: hashPassword(u.password || STAFF_PASSWORD) },
    });
  }

  // สิทธิ์เอเจนซี่เริ่มต้น (เหมือน seed เดิม)
  for (const agencyId of ["risingstar", "anna", "dee", "taya", "park", "oleg", "harry", "acc"]) {
    for (const projectId of ["loveit", "lumina", "olympus"]) {
      await prisma.agencyPermission.upsert({
        where: { id: `${agencyId}_${projectId}` },
        update: {},
        create: { id: `${agencyId}_${projectId}`, agencyId, projectId, status: "active", roles: FULL_ROLES, unitVisibility: { mode: "ALL" }, assignedBy: "System Admin" },
      });
    }
  }

  if (process.env.SEED_SAMPLE_DATA === "false") {
    console.log("สร้างผู้ใช้เริ่มต้นแล้ว ข้ามข้อมูลห้องตัวอย่าง (SEED_SAMPLE_DATA=false)");
    return;
  }

  const existing = await prisma.room.count();
  if (existing > 0) {
    console.log(`มีข้อมูลห้องอยู่แล้ว ${existing} ห้อง ข้ามข้อมูลตัวอย่าง (ผู้ใช้เริ่มต้นถูกสร้าง/คงไว้)`);
    return;
  }

  const rooms = sampleRooms();
  await prisma.room.createMany({ data: rooms });
  console.log(`Seed เสร็จสิ้น: ${USERS.length} ผู้ใช้, ห้องตัวอย่าง ${rooms.length} ห้อง (LOVEIT A–D + LUMINA)`);
  console.log(`ล็อกอิน admin / ${ADMIN_PASSWORD} — เปลี่ยนรหัสผ่านทันทีที่ User Management`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
