// ข้อมูลตัวอย่างและผู้ใช้เริ่มต้น — รันด้วย `npm run db:seed` (ใช้ได้ทั้งเครื่อง dev และ Cloud Run Job)
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function main() {
  // ผู้ใช้เริ่มต้น (เปลี่ยนรหัสผ่านหลังล็อกอินครั้งแรก) — override ได้ด้วย SEED_ADMIN_PASSWORD
  const users = [
    { username: "admin", name: "ผู้ดูแลระบบ", role: "ADMIN", password: process.env.SEED_ADMIN_PASSWORD || "admin1234" },
    { username: "closer", name: "Manager A", role: "CLOSER", password: "closer1234" },
    { username: "sales", name: "Ploy", role: "SALES", password: "sales1234" },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: { username: u.username, name: u.name, role: u.role, passwordHash: hashPassword(u.password) },
    });
  }

  if (process.env.SEED_SAMPLE_DATA === "false") {
    console.log("สร้าง/คงผู้ใช้เริ่มต้นแล้ว ข้ามข้อมูลตัวอย่าง (SEED_SAMPLE_DATA=false)");
    return;
  }

  const existing = await prisma.project.count();
  if (existing > 0) {
    console.log("มีข้อมูลโครงการอยู่แล้ว ข้ามการ seed ข้อมูลตัวอย่าง (ผู้ใช้เริ่มต้นถูกสร้าง/คงไว้)");
    return;
  }

  const seaside = await prisma.project.create({
    data: {
      name: "Seaside Residence",
      location: "Sea-side / Banglamung Soi 16",
      type: "HIGH_RISE",
      status: "COMPLETED",
      note: "โครงการสร้างเสร็จ พร้อมโอน",
      units: {
        create: [
          { unitNo: "0805", floor: 8, unitType: "STUDIO", sizeSqm: 28, price: 1990000, view: "Pool view" },
          { unitNo: "1202", floor: 12, unitType: "ONE_BED", sizeSqm: 35, price: 2890000, view: "Sea view" },
          { unitNo: "2101", floor: 21, unitType: "TWO_BED", sizeSqm: 62, price: 5490000, view: "Sea view" },
          { unitNo: "PH01", floor: 30, unitType: "PENTHOUSE", sizeSqm: 140, price: 15900000, view: "Panoramic sea view" },
        ],
      },
    },
  });

  await prisma.project.create({
    data: {
      name: "Pratumnak Hill Garden",
      location: "Pratumnak",
      type: "LOW_RISE",
      status: "SELLING",
      units: {
        create: [
          { unitNo: "A-201", floor: 2, unitType: "ONE_BED", sizeSqm: 38, price: 2450000, view: "Garden view" },
          { unitNo: "A-305", floor: 3, unitType: "TWO_BED", sizeSqm: 58, price: 3990000, view: "Garden view" },
          { unitNo: "B-101", floor: 1, unitType: "STUDIO", sizeSqm: 26, price: 1690000, view: "Pool access" },
        ],
      },
    },
  });

  const agency = await prisma.agency.create({
    data: { name: "Pattaya Prime Property", contact: "Khun Nok", phone: "081-000-0000", isVip: true, commissionRate: 3 },
  });

  const customer = await prisma.customer.create({
    data: {
      name: "John Smith",
      nationality: "British",
      age: 58,
      inThailand: true,
      firstTimeBuyer: false,
      budget: 3000000,
      note: "เคยซื้อ 1 ห้องนอนที่โครงการเดิม อยากได้วิวทะเล",
    },
  });

  const unit = await prisma.unit.findUniqueOrThrow({
    where: { projectId_unitNo: { projectId: seaside.id, unitNo: "1202" } },
  });

  await prisma.$transaction([
    prisma.booking.create({
      data: {
        unitId: unit.id,
        customerId: customer.id,
        agencyId: agency.id,
        agreedPrice: 2790000,
        deposit: 100000,
        commissionRate: 3,
        status: "CONFIRMED",
        salesRep: "Ploy",
        closer: "Manager A",
        note: "ส่วนลดพิเศษ 100,000 + cashback",
      },
    }),
    prisma.unit.update({ where: { id: unit.id }, data: { status: "RESERVED" } }),
  ]);

  await prisma.followUp.createMany({
    data: [
      { customerId: customer.id, agencyId: agency.id, type: "CALL", note: "โทรสอบถามงบและประเภทห้อง ส่งต่อ Closer แล้ว", doneAt: new Date(), createdBy: "Ploy" },
      { customerId: customer.id, agencyId: agency.id, type: "APPOINTMENT", note: "นัดเอเจนซี่พาลูกค้าเข้าออฟฟิศดูห้อง 1202", dueAt: new Date(Date.now() + 2 * 24 * 3600 * 1000), createdBy: "Ploy" },
    ],
  });

  console.log("Seed เสร็จสิ้น: 3 ผู้ใช้ (admin/closer/sales), 2 โครงการ, 7 ยูนิต, 1 เอเจนซี่, 1 ลูกค้า, 1 การจอง, 2 การติดตาม");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
