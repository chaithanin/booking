import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BOOKING_STATUS, UNIT_STATUS } from "@/lib/constants";
import { formatBaht, formatDate, label } from "@/lib/format";
import { Badge, Card, EmptyRow, PageHeader, Stat, Table } from "@/components/ui";

export default async function DashboardPage() {
  const [projects, unitsByStatus, bookingsByStatus, recentBookings, pipeline] = await Promise.all([
    prisma.project.count(),
    prisma.unit.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.booking.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.booking.findMany({
      take: 8,
      orderBy: { createdAt: "desc" },
      include: { unit: { include: { project: true } }, customer: true, agency: true },
    }),
    prisma.booking.aggregate({
      _sum: { agreedPrice: true, deposit: true },
      where: { status: { in: ["PENDING", "CONFIRMED"] } },
    }),
  ]);

  const unitCount = (s: string) => unitsByStatus.find((u) => u.status === s)?._count._all ?? 0;
  const bookingCount = (s: string) => bookingsByStatus.find((b) => b.status === s)?._count._all ?? 0;

  return (
    <>
      <PageHeader title="ภาพรวม" subtitle="สรุปสถานะยูนิตและการจองทั้งหมด" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="โครงการ" value={projects} />
        <Stat label="ยูนิตว่าง" value={unitCount("AVAILABLE")} hint={`จองแล้ว ${unitCount("RESERVED")} · ขายแล้ว ${unitCount("SOLD")}`} />
        <Stat label="รอยืนยัน" value={bookingCount("PENDING")} hint={`ยืนยันแล้ว ${bookingCount("CONFIRMED")}`} />
        <Stat label="มูลค่าจองที่รอโอน" value={formatBaht(pipeline._sum.agreedPrice ?? 0)} hint={`เงินจองรวม ${formatBaht(pipeline._sum.deposit ?? 0)}`} />
      </div>

      <Card title="การจองล่าสุด" className="mt-6">
        <Table headers={["วันที่", "โครงการ / ห้อง", "ลูกค้า", "เอเจนซี่", "ราคาตกลง", "สถานะ"]}>
          {recentBookings.length === 0 && <EmptyRow colSpan={6} text="ยังไม่มีการจอง — เริ่มจากเพิ่มโครงการและยูนิตก่อน" />}
          {recentBookings.map((b) => (
            <tr key={b.id}>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(b.bookingDate)}</td>
              <td className="px-4 py-2.5">
                <Link href={`/projects/${b.unit.projectId}`} className="font-medium hover:underline">
                  {b.unit.project.name}
                </Link>
                <span className="text-zinc-500"> · {b.unit.unitNo}</span>
              </td>
              <td className="px-4 py-2.5">{b.customer.name}</td>
              <td className="px-4 py-2.5">{b.agency?.name ?? "-"}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.agreedPrice)}</td>
              <td className="px-4 py-2.5"><Badge status={b.status}>{label(BOOKING_STATUS, b.status)}</Badge></td>
            </tr>
          ))}
        </Table>
        <div className="mt-3 text-right text-sm">
          <Link href="/bookings" className="text-zinc-600 hover:underline dark:text-zinc-300">ดูการจองทั้งหมด →</Link>
        </div>
      </Card>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {(Object.keys(UNIT_STATUS) as (keyof typeof UNIT_STATUS)[]).map((s) => (
          <Link key={s} href={`/units?status=${s}`} className="block">
            <Stat label={`ยูนิต${UNIT_STATUS[s]}`} value={unitCount(s)} hint="คลิกเพื่อดูรายการ" />
          </Link>
        ))}
      </div>
    </>
  );
}
