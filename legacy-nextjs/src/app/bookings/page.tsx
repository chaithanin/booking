import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, getCurrentUser } from "@/lib/auth";
import { updateBookingStatus } from "@/lib/actions";
import { BOOKING_STATUS, BOOKING_TRANSITIONS, type BookingStatus } from "@/lib/constants";
import { formatBaht, formatDate, label } from "@/lib/format";
import { Alert, Badge, EmptyRow, PageHeader, Table, inputClass } from "@/components/ui";

const transitionLabel: Record<BookingStatus, string> = {
  PENDING: "รอยืนยัน",
  CONFIRMED: "ยืนยัน",
  COMPLETED: "โอนแล้ว",
  CANCELLED: "ยกเลิก",
};

export default async function BookingsPage(props: PageProps<"/bookings">) {
  const [sp, user] = await Promise.all([props.searchParams, getCurrentUser()]);
  const canChange = can.changeBookingStatus(user);
  const status = typeof sp.status === "string" && sp.status in BOOKING_STATUS ? sp.status : "";
  const created = typeof sp.created === "string" ? sp.created : "";

  const bookings = await prisma.booking.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    include: { unit: { include: { project: true } }, customer: true, agency: true },
  });

  return (
    <>
      <PageHeader
        title="การจอง"
        subtitle={`พบ ${bookings.length} รายการ${canChange ? "" : " · เฉพาะ Closer/ผู้ดูแลระบบเปลี่ยนสถานะได้"}`}
        action={
          <Link href="/bookings/new" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
            + จองยูนิต
          </Link>
        }
      />
      {created && <div className="mb-4"><Alert state={{ success: "บันทึกการจองเรียบร้อย ยูนิตถูกเปลี่ยนสถานะเป็น “จองแล้ว”" }} /></div>}

      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-600 dark:text-zinc-300">สถานะ</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">ทั้งหมด</option>
            {Object.entries(BOOKING_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">กรอง</button>
      </form>

      <Table headers={["วันที่จอง", "โครงการ / ห้อง", "ลูกค้า", "เอเจนซี่", "ราคาตกลง", "เงินจอง", "ทีมขาย", "สถานะ", "ดำเนินการ"]}>
        {bookings.length === 0 && <EmptyRow colSpan={9} />}
        {bookings.map((b) => {
          const next = canChange ? (BOOKING_TRANSITIONS[b.status as BookingStatus] ?? []) : [];
          return (
            <tr key={b.id} className={b.id === created ? "bg-emerald-50/60 dark:bg-emerald-900/10" : ""}>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(b.bookingDate)}</td>
              <td className="px-4 py-2.5">
                <Link href={`/projects/${b.unit.projectId}`} className="font-medium hover:underline">{b.unit.project.name}</Link>
                <span className="text-zinc-500"> · {b.unit.unitNo}</span>
              </td>
              <td className="px-4 py-2.5"><Link href={`/customers/${b.customerId}`} className="hover:underline">{b.customer.name}</Link></td>
              <td className="px-4 py-2.5">{b.agency ? <Link href={`/agencies/${b.agencyId}`} className="hover:underline">{b.agency.name}</Link> : "-"}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.agreedPrice)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.deposit)}</td>
              <td className="px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                {b.salesRep && <div>Sales: {b.salesRep}</div>}
                {b.closer && <div>Closer: {b.closer}</div>}
                {!b.salesRep && !b.closer && "-"}
              </td>
              <td className="px-4 py-2.5"><Badge status={b.status}>{label(BOOKING_STATUS, b.status)}</Badge></td>
              <td className="px-4 py-2.5">
                <div className="flex gap-1">
                  {next.map((s) => (
                    <form key={s} action={updateBookingStatus}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="status" value={s} />
                      <button
                        type="submit"
                        className={`rounded-md border px-2 py-1 text-xs ${
                          s === "CANCELLED"
                            ? "border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                            : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        }`}
                      >
                        {transitionLabel[s]}
                      </button>
                    </form>
                  ))}
                </div>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
