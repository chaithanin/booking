import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { createCustomer } from "@/lib/actions";
import { formatBaht } from "@/lib/format";
import { Card, EmptyRow, Field, PageHeader, Table, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function CustomersPage() {
  const customers = await prisma.customer.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { bookings: true } } },
  });

  return (
    <>
      <PageHeader title="ลูกค้า" subtitle="คลิกชื่อลูกค้าเพื่อดูรายละเอียด แก้ไข และบันทึกการติดตาม/นัดหมาย" />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table headers={["ชื่อ", "ติดต่อ", "สัญชาติ / อายุ", "งบประมาณ", "อยู่ในไทย", "ซื้อครั้งแรก", "จอง"]}>
          {customers.length === 0 && <EmptyRow colSpan={7} />}
          {customers.map((c) => (
            <tr key={c.id}>
              <td className="px-4 py-2.5">
                <Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                {c.note && <div className="text-xs text-zinc-500">{c.note}</div>}
              </td>
              <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-300">
                <div>{c.phone ?? "-"}</div>
                <div className="text-xs">{c.email ?? ""}</div>
              </td>
              <td className="px-4 py-2.5">{c.nationality ?? "-"}{c.age ? ` / ${c.age}` : ""}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(c.budget)}</td>
              <td className="px-4 py-2.5">{c.inThailand ? "ใช่" : "ต่างประเทศ"}</td>
              <td className="px-4 py-2.5">{c.firstTimeBuyer ? "ใช่" : "เคยซื้อแล้ว"}</td>
              <td className="px-4 py-2.5">{c._count.bookings}</td>
            </tr>
          ))}
        </Table>

        <Card title="เพิ่มลูกค้า">
          <ActionForm action={createCustomer} submitLabel="บันทึกลูกค้า">
            <Field label="ชื่อ-นามสกุล"><input name="name" required className={inputClass} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="โทรศัพท์"><input name="phone" className={inputClass} /></Field>
              <Field label="อีเมล"><input name="email" type="email" className={inputClass} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="สัญชาติ"><input name="nationality" className={inputClass} /></Field>
              <Field label="อายุ"><input name="age" type="number" min={0} className={inputClass} /></Field>
            </div>
            <Field label="งบประมาณ (บาท)"><input name="budget" type="number" min={0} className={inputClass} /></Field>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="inThailand" defaultChecked /> อยู่ในประเทศไทย</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="firstTimeBuyer" defaultChecked /> ซื้อครั้งแรก</label>
            </div>
            <Field label="หมายเหตุ (เช่น เคยซื้อโครงการไหน / ห้องแบบไหน)"><textarea name="note" rows={2} className={inputClass} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
