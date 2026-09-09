import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, getCurrentUser } from "@/lib/auth";
import { deleteAgency, updateAgency } from "@/lib/actions";
import { BOOKING_STATUS } from "@/lib/constants";
import { formatBaht, formatDate, formatPercent, label } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Stat, Table, UrlError, dangerButtonClass, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { commissionOf } from "@/lib/commission";

export default async function AgencyDetailPage(props: PageProps<"/agencies/[id]">) {
  const [{ id }, sp, user] = await Promise.all([props.params, props.searchParams, getCurrentUser()]);
  const agency = await prisma.agency.findUnique({
    where: { id },
    include: { bookings: { include: { unit: { include: { project: true } }, customer: true }, orderBy: { createdAt: "desc" } } },
  });
  if (!agency) notFound();
  const isAdmin = can.manageMaster(user);

  const completed = agency.bookings.filter((b) => b.status === "COMPLETED");
  const active = agency.bookings.filter((b) => b.status === "PENDING" || b.status === "CONFIRMED");
  const paidCommission = completed.reduce((s, b) => s + commissionOf(b, agency.commissionRate), 0);
  const pendingCommission = active.reduce((s, b) => s + commissionOf(b, agency.commissionRate), 0);

  return (
    <>
      <PageHeader
        title={agency.name}
        subtitle={[agency.contact, agency.phone, agency.email, `คอมมิชชั่น ${formatPercent(agency.commissionRate)}`, agency.isVip ? "VIP" : null].filter(Boolean).join(" · ")}
        action={
          <div className="flex items-center gap-2">
            {isAdmin && agency.bookings.length === 0 && (
              <ConfirmForm action={deleteAgency} message={`ลบเอเจนซี่ ${agency.name}?`}>
                <input type="hidden" name="id" value={agency.id} />
                <button type="submit" className={dangerButtonClass}>ลบ</button>
              </ConfirmForm>
            )}
            <Link href="/agencies" className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← เอเจนซี่</Link>
          </div>
        }
      />
      <UrlError code={sp.error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="การจองทั้งหมด" value={agency.bookings.length} />
        <Stat label="โอนแล้ว" value={completed.length} hint={`รอโอน ${active.length}`} />
        <Stat label="คอมมิชชั่นที่ต้องจ่าย" value={formatBaht(paidCommission)} hint="จากยอดที่โอนแล้ว" />
        <Stat label="คอมมิชชั่นรอโอน" value={formatBaht(pendingCommission)} hint="จากการจองที่ยังไม่โอน" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="การจองผ่านเอเจนซี่นี้">
          <Table headers={["วันที่", "โครงการ / ห้อง", "ลูกค้า", "ราคาตกลง", "อัตรา", "คอมมิชชั่น", "สถานะ"]}>
            {agency.bookings.length === 0 && <EmptyRow colSpan={7} />}
            {agency.bookings.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(b.bookingDate)}</td>
                <td className="px-4 py-2.5"><Link href={`/projects/${b.unit.projectId}`} className="hover:underline">{b.unit.project.name}</Link> · {b.unit.unitNo}</td>
                <td className="px-4 py-2.5"><Link href={`/customers/${b.customerId}`} className="hover:underline">{b.customer.name}</Link></td>
                <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.agreedPrice)}</td>
                <td className="px-4 py-2.5">{formatPercent(b.commissionRate ?? agency.commissionRate)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(commissionOf(b, agency.commissionRate))}</td>
                <td className="px-4 py-2.5"><Badge status={b.status}>{label(BOOKING_STATUS, b.status)}</Badge></td>
              </tr>
            ))}
          </Table>
        </Card>

        {isAdmin ? (
          <Card title="แก้ไขเอเจนซี่">
            <ActionForm action={updateAgency} submitLabel="บันทึกการแก้ไข">
              <input type="hidden" name="id" value={agency.id} />
              <Field label="ชื่อเอเจนซี่"><input name="name" required defaultValue={agency.name} className={inputClass} /></Field>
              <Field label="ผู้ติดต่อ"><input name="contact" defaultValue={agency.contact ?? ""} className={inputClass} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="โทรศัพท์"><input name="phone" defaultValue={agency.phone ?? ""} className={inputClass} /></Field>
                <Field label="อีเมล"><input name="email" type="email" defaultValue={agency.email ?? ""} className={inputClass} /></Field>
              </div>
              <Field label="อัตราคอมมิชชั่น (%) — ใช้กับการจองใหม่"><input name="commissionRate" type="number" step="0.01" min={0} max={100} defaultValue={agency.commissionRate} className={inputClass} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isVip" defaultChecked={agency.isVip} /> เอเจนซี่ VIP</label>
              <Field label="หมายเหตุ"><textarea name="note" rows={2} defaultValue={agency.note ?? ""} className={inputClass} /></Field>
            </ActionForm>
          </Card>
        ) : (
          <Card title="ข้อมูลเอเจนซี่">
            <dl className="space-y-1 text-sm">
              <div><dt className="inline text-zinc-500">ผู้ติดต่อ: </dt><dd className="inline">{agency.contact ?? "-"}</dd></div>
              <div><dt className="inline text-zinc-500">โทร: </dt><dd className="inline">{agency.phone ?? "-"}</dd></div>
              <div><dt className="inline text-zinc-500">อีเมล: </dt><dd className="inline">{agency.email ?? "-"}</dd></div>
              <div><dt className="inline text-zinc-500">หมายเหตุ: </dt><dd className="inline">{agency.note ?? "-"}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-zinc-500">เฉพาะผู้ดูแลระบบแก้ไขข้อมูลเอเจนซี่ได้</p>
          </Card>
        )}
      </div>
    </>
  );
}
