import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.project.count();
  if (existing > 0) {
    console.log("มีข้อมูลอยู่แล้ว ข้ามการ seed");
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
    data: { name: "Pattaya Prime Property", contact: "Khun Nok", phone: "081-000-0000", isVip: true },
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
        status: "CONFIRMED",
        salesRep: "Ploy",
        closer: "Manager A",
        note: "ส่วนลดพิเศษ 100,000 + cashback",
      },
    }),
    prisma.unit.update({ where: { id: unit.id }, data: { status: "RESERVED" } }),
  ]);

  console.log("Seed เสร็จสิ้น: 2 โครงการ, 7 ยูนิต, 1 เอเจนซี่, 1 ลูกค้า, 1 การจอง");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
