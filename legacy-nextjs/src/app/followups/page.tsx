import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, can } from "@/lib/auth";
import { createFollowUp, deleteFollowUp, toggleFollowUpDone } from "@/lib/actions";
import { FOLLOWUP_TYPES } from "@/lib/constants";
import { formatDateTime, label } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Stat, Table, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";

type Row = Awaited<ReturnType<typeof loadRows>>[number];

function loadRows(where: object) {
  return prisma.followUp.findMany({
    where,
    include: { customer: true, agency: true },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
  });
}

export default async function FollowUpsPage(props: PageProps<"/followups">) {
  const [sp, user] = await Promise.all([props.searchParams, getCurrentUser()]);
  const view = sp.view === "done" ? "done" : "open";
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const [rows, customers, agencies] = await Promise.all([
    loadRows(view === "done" ? { doneAt: { not: null } } : { doneAt: null }),
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.agency.findMany({ orderBy: { name: "asc" } }),
  ]);

  const overdue = rows.filter((r) => !r.doneAt && r.dueAt && r.dueAt < now);
  const today = rows.filter((r) => !r.doneAt && r.dueAt && r.dueAt >= now && r.dueAt <= endOfToday);
  const isAdmin = can.manageMaster(user);

  const renderRow = (f: Row) => {
    const isOverdue = !f.doneAt && f.dueAt && f.dueAt < now;
    return (
      <tr key={f.id} className={f.doneAt ? "text-zinc-400" : ""}>
        <td className={`px-4 py-2.5 whitespace-nowrap ${isOverdue ? "font-medium text-rose-600" : ""}`}>{formatDateTime(f.dueAt)}</td>
        <td className="px-4 py-2.5"><Link href={`/customers/${f.customerId}`} className="font-medium hover:underline">{f.customer.name}</Link></td>
        <td className="px-4 py-2.5">{label(FOLLOWUP_TYPES, f.type)}</td>
        <td className="px-4 py-2.5">{f.note ?? "-"}</td>
        <td className="px-4 py-2.5">{f.agency?.name ?? "-"}</td>
        <td className="px-4 py-2.5 text-xs">{f.createdBy ?? "-"}</td>
        <td className="px-4 py-2.5">{f.doneAt ? <Badge status="COMPLETED">เสร็จ {formatDateTime(f.doneAt)}</Badge> : isOverdue ? <Badge status="CANCELLED">เลยกำหนด</Badge> : <Badge status="PENDING">รอดำเนินการ</Badge>}</td>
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
  };

  return (
    <>
      <PageHeader title="ติดตามลูกค้า / นัดหมาย" subtitle="ตามกติกา: ถ้าเอเจนซี่ยังไม่นัด ให้ติดตามภายใน 1–2 วัน" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="เลยกำหนด" value={overdue.length} />
        <Stat label="วันนี้" value={today.length} />
        <Stat label="รอดำเนินการทั้งหมด" value={view === "open" ? rows.length : "-"} />
        <Link href={view === "open" ? "/followups?view=done" : "/followups"} className="block">
          <Stat label={view === "open" ? "ดูรายการที่เสร็จแล้ว" : "กลับไปรายการค้าง"} value="→" />
        </Link>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_1fr]">
        <Table headers={["กำหนด", "ลูกค้า", "ประเภท", "รายละเอียด", "เอเจนซี่", "โดย", "สถานะ", ""]}>
          {rows.length === 0 && <EmptyRow colSpan={8} text={view === "open" ? "ไม่มีรายการค้าง" : "ยังไม่มีรายการที่เสร็จแล้ว"} />}
          {rows.map(renderRow)}
        </Table>

        <Card title="เพิ่มการติดตาม">
          {customers.length === 0 ? (
            <p className="text-sm text-zinc-500">ยังไม่มีลูกค้า — <Link href="/customers" className="underline">เพิ่มลูกค้า</Link> ก่อน</p>
          ) : (
            <ActionForm action={createFollowUp} submitLabel="บันทึก">
              <Field label="ลูกค้า">
                <select name="customerId" required className={inputClass}>
                  <option value="">— เลือกลูกค้า —</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="ประเภท">
                <select name="type" className={inputClass}>
                  {Object.entries(FOLLOWUP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="กำหนด / วันนัด"><input name="dueAt" type="datetime-local" className={inputClass} /></Field>
              <Field label="เอเจนซี่">
                <select name="agencyId" className={inputClass}>
                  <option value="">—</option>
                  {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="รายละเอียด"><textarea name="note" rows={2} className={inputClass} /></Field>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
