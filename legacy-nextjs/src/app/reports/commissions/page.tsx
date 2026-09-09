import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, requireUser } from "@/lib/auth";
import { commissionOf } from "@/lib/commission";
import { BOOKING_STATUS } from "@/lib/constants";
import { formatBaht, formatDate, formatPercent, label } from "@/lib/format";
import { Badge, Card, EmptyRow, PageHeader, Stat, Table, inputClass } from "@/components/ui";

function monthRange(ym: string): { start: Date; end: Date } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return null;
  const start = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - 7 * 3600 * 1000); // เวลาไทย UTC+7
  const end = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1) - 7 * 3600 * 1000);
  return { start, end };
}

export default async function CommissionReportPage(props: PageProps<"/reports/commissions">) {
  const user = await requireUser();
  if (!can.viewReports(user)) notFound();
  const sp = await props.searchParams;
  const month = typeof sp.month === "string" ? sp.month : "";
  const range = month ? monthRange(month) : null;

  const bookings = await prisma.booking.findMany({
    where: {
      agencyId: { not: null },
      status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
      ...(range && { bookingDate: { gte: range.start, lt: range.end } }),
    },
    include: { agency: true, unit: { include: { project: true } }, customer: true },
    orderBy: [{ agency: { name: "asc" } }, { bookingDate: "desc" }],
  });

  type Group = { name: string; id: string; rate: number; count: number; completed: number; paid: number; pending: number; sales: number };
  const groups = new Map<string, Group>();
  for (const b of bookings) {
    if (!b.agency) continue;
    const g = groups.get(b.agency.id) ?? { name: b.agency.name, id: b.agency.id, rate: b.agency.commissionRate, count: 0, completed: 0, paid: 0, pending: 0, sales: 0 };
    const c = commissionOf(b, b.agency.commissionRate);
    g.count += 1;
    if (b.status === "COMPLETED") { g.completed += 1; g.paid += c; g.sales += b.agreedPrice; } else { g.pending += c; }
    groups.set(b.agency.id, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.paid - a.paid);
  const totalPaid = rows.reduce((s, g) => s + g.paid, 0);
  const totalPending = rows.reduce((s, g) => s + g.pending, 0);
  const totalSales = rows.reduce((s, g) => s + g.sales, 0);

  return (
    <>
      <PageHeader title="รายงานคอมมิชชั่นเอเจนซี่" subtitle="คำนวณจากราคาที่ตกลง × อัตราคอมมิชชั่น ณ วันจอง (คอมมิชชั่นที่ต้องจ่ายนับเฉพาะรายการที่โอนแล้ว)" />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-600 dark:text-zinc-300">เดือนที่จอง</span>
          <input type="month" name="month" defaultValue={month} className={inputClass} />
        </label>
        <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">ดูรายงาน</button>
        {month && <Link href="/reports/commissions" className="text-sm text-zinc-500 hover:underline">ล้างตัวกรอง</Link>}
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="ยอดขายที่โอนแล้ว (ผ่านเอเจนซี่)" value={formatBaht(totalSales)} />
        <Stat label="คอมมิชชั่นที่ต้องจ่าย" value={formatBaht(totalPaid)} />
        <Stat label="คอมมิชชั่นรอโอน" value={formatBaht(totalPending)} />
        <Stat label="เอเจนซี่ที่มีการจอง" value={rows.length} />
      </div>

      <Card title="สรุปรายเอเจนซี่" className="mt-6">
        <Table headers={["เอเจนซี่", "อัตราปัจจุบัน", "จองทั้งหมด", "โอนแล้ว", "ยอดขายที่โอน", "คอมมิชชั่นที่ต้องจ่าย", "คอมมิชชั่นรอโอน"]}>
          {rows.length === 0 && <EmptyRow colSpan={7} text="ไม่มีการจองผ่านเอเจนซี่ในช่วงที่เลือก" />}
          {rows.map((g) => (
            <tr key={g.id}>
              <td className="px-4 py-2.5"><Link href={`/agencies/${g.id}`} className="font-medium hover:underline">{g.name}</Link></td>
              <td className="px-4 py-2.5">{formatPercent(g.rate)}</td>
              <td className="px-4 py-2.5">{g.count}</td>
              <td className="px-4 py-2.5">{g.completed}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(g.sales)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap font-medium">{formatBaht(g.paid)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(g.pending)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="รายละเอียดรายการ" className="mt-6">
        <Table headers={["วันที่จอง", "เอเจนซี่", "โครงการ / ห้อง", "ลูกค้า", "ราคาตกลง", "อัตรา", "คอมมิชชั่น", "สถานะ"]}>
          {bookings.length === 0 && <EmptyRow colSpan={8} />}
          {bookings.map((b) => (
            <tr key={b.id}>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(b.bookingDate)}</td>
              <td className="px-4 py-2.5">{b.agency?.name}</td>
              <td className="px-4 py-2.5">{b.unit.project.name} · {b.unit.unitNo}</td>
              <td className="px-4 py-2.5">{b.customer.name}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.agreedPrice)}</td>
              <td className="px-4 py-2.5">{formatPercent(b.commissionRate ?? b.agency?.commissionRate)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(commissionOf(b, b.agency?.commissionRate ?? 0))}</td>
              <td className="px-4 py-2.5"><Badge status={b.status}>{label(BOOKING_STATUS, b.status)}</Badge></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
