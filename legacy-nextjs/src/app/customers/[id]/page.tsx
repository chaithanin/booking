import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, getCurrentUser } from "@/lib/auth";
import { createFollowUp, deleteCustomer, deleteFollowUp, toggleFollowUpDone, updateCustomer } from "@/lib/actions";
import { BOOKING_STATUS, FOLLOWUP_TYPES } from "@/lib/constants";
import { formatBaht, formatDate, formatDateTime, label } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Table, UrlError, dangerButtonClass, inputClass, secondaryButtonClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";

export default async function CustomerDetailPage(props: PageProps<"/customers/[id]">) {
  const [{ id }, sp, user] = await Promise.all([props.params, props.searchParams, getCurrentUser()]);
  const [customer, agencies] = await Promise.all([
    prisma.customer.findUnique({
      where: { id },
      include: {
        bookings: { include: { unit: { include: { project: true } }, agency: true }, orderBy: { createdAt: "desc" } },
        followUps: { include: { agency: true }, orderBy: [{ doneAt: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }] },
      },
    }),
    prisma.agency.findMany({ orderBy: { name: "asc" } }),
  ]);
  if (!customer) notFound();
  const isAdmin = can.manageMaster(user);

  return (
    <>
      <PageHeader
        title={customer.name}
        subtitle={[customer.nationality, customer.age ? `${customer.age} ปี` : null, customer.inThailand ? "อยู่ในไทย" : "อยู่ต่างประเทศ", customer.firstTimeBuyer ? "ซื้อครั้งแรก" : "เคยซื้อแล้ว", customer.budget ? `งบ ${formatBaht(customer.budget)}` : null].filter(Boolean).join(" · ")}
        action={
          <div className="flex items-center gap-2">
            <Link href={`/bookings/new?customerId=${customer.id}`} className={secondaryButtonClass}>จองยูนิตให้ลูกค้านี้</Link>
            {isAdmin && customer.bookings.length === 0 && (
              <ConfirmForm action={deleteCustomer} message={`ลบลูกค้า ${customer.name}?`}>
                <input type="hidden" name="id" value={customer.id} />
                <button type="submit" className={dangerButtonClass}>ลบ</button>
              </ConfirmForm>
            )}
            <Link href="/customers" className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← ลูกค้า</Link>
          </div>
        }
      />
      <UrlError code={sp.error} />

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Card title="การติดตาม / นัดหมาย">
            <Table headers={["กำหนด", "ประเภท", "รายละเอียด", "เอเจนซี่", "โดย", "สถานะ", ""]}>
              {customer.followUps.length === 0 && <EmptyRow colSpan={7} text="ยังไม่มีการติดตาม" />}
              {customer.followUps.map((f) => {
                const overdue = !f.doneAt && f.dueAt && f.dueAt < new Date();
                return (
                  <tr key={f.id} className={f.doneAt ? "text-zinc-400" : ""}>
                    <td className={`px-4 py-2.5 whitespace-nowrap ${overdue ? "font-medium text-rose-600" : ""}`}>{formatDateTime(f.dueAt)}</td>
                    <td className="px-4 py-2.5">{label(FOLLOWUP_TYPES, f.type)}</td>
                    <td className="px-4 py-2.5">{f.note ?? "-"}</td>
                    <td className="px-4 py-2.5">{f.agency?.name ?? "-"}</td>
                    <td className="px-4 py-2.5 text-xs">{f.createdBy ?? "-"}</td>
                    <td className="px-4 py-2.5">{f.doneAt ? <Badge status="COMPLETED">เสร็จแล้ว</Badge> : overdue ? <Badge status="CANCELLED">เลยกำหนด</Badge> : <Badge status="PENDING">รอดำเนินการ</Badge>}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <form action={toggleFollowUpDone} className="inline">
                        <input type="hidden" name="id" value={f.id} />
                        <button type="submit" className="text-xs hover:underline">{f.doneAt ? "ยกเลิกเสร็จ" : "ทำเสร็จ"}</button>
                      </form>
                      {(isAdmin || f.createdBy === user?.name) && (
                        <ConfirmForm action={deleteFollowUp} message="ลบรายการติดตามนี้?" className="ml-3 inline">
                          <input type="hidden" name="id" value={f.id} />
                          <button type="submit" className="text-xs text-rose-600 hover:underline">ลบ</button>
                        </ConfirmForm>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>

          <Card title="ประวัติการจอง">
            <Table headers={["วันที่", "โครงการ / ห้อง", "เอเจนซี่", "ราคาตกลง", "สถานะ"]}>
              {customer.bookings.length === 0 && <EmptyRow colSpan={5} text="ยังไม่มีการจอง" />}
              {customer.bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(b.bookingDate)}</td>
                  <td className="px-4 py-2.5"><Link href={`/projects/${b.unit.projectId}`} className="hover:underline">{b.unit.project.name}</Link> · {b.unit.unitNo}</td>
                  <td className="px-4 py-2.5">{b.agency?.name ?? "-"}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(b.agreedPrice)}</td>
                  <td className="px-4 py-2.5"><Badge status={b.status}>{label(BOOKING_STATUS, b.status)}</Badge></td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="เพิ่มการติดตาม / นัดหมาย">
            <ActionForm action={createFollowUp} submitLabel="บันทึกการติดตาม">
              <input type="hidden" name="customerId" value={customer.id} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="ประเภท">
                  <select name="type" className={inputClass}>
                    {Object.entries(FOLLOWUP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
                <Field label="กำหนด / วันนัด"><input name="dueAt" type="datetime-local" className={inputClass} /></Field>
              </div>
              <Field label="เอเจนซี่ที่เกี่ยวข้อง">
                <select name="agencyId" className={inputClass}>
                  <option value="">—</option>
                  {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="รายละเอียด"><textarea name="note" rows={2} placeholder="เช่น โทรแล้วรอเอเจนซี่ยืนยันวันเข้าออฟฟิศ" className={inputClass} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="done" /> ทำเสร็จแล้ว (บันทึกย้อนหลัง)</label>
            </ActionForm>
          </Card>

          <Card title="แก้ไขข้อมูลลูกค้า">
            <ActionForm action={updateCustomer} submitLabel="บันทึกการแก้ไข">
              <input type="hidden" name="id" value={customer.id} />
              <Field label="ชื่อ-นามสกุล"><input name="name" required defaultValue={customer.name} className={inputClass} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="โทรศัพท์"><input name="phone" defaultValue={customer.phone ?? ""} className={inputClass} /></Field>
                <Field label="อีเมล"><input name="email" type="email" defaultValue={customer.email ?? ""} className={inputClass} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="สัญชาติ"><input name="nationality" defaultValue={customer.nationality ?? ""} className={inputClass} /></Field>
                <Field label="อายุ"><input name="age" type="number" min={0} defaultValue={customer.age ?? ""} className={inputClass} /></Field>
              </div>
              <Field label="งบประมาณ (บาท)"><input name="budget" type="number" min={0} defaultValue={customer.budget ?? ""} className={inputClass} /></Field>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" name="inThailand" defaultChecked={customer.inThailand} /> อยู่ในประเทศไทย</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="firstTimeBuyer" defaultChecked={customer.firstTimeBuyer} /> ซื้อครั้งแรก</label>
              </div>
              <Field label="หมายเหตุ"><textarea name="note" rows={2} defaultValue={customer.note ?? ""} className={inputClass} /></Field>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
