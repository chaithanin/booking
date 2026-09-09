import { prisma } from "@/lib/prisma";
import { createAgency } from "@/lib/actions";
import { Badge, Card, EmptyRow, Field, PageHeader, Table, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function AgenciesPage() {
  const agencies = await prisma.agency.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { bookings: true } } },
  });

  return (
    <>
      <PageHeader title="เอเจนซี่" subtitle="เอเจนซี่ที่พาลูกค้ามาจอง" />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table headers={["เอเจนซี่", "ผู้ติดต่อ", "โทรศัพท์", "อีเมล", "VIP", "จำนวนจอง"]}>
          {agencies.length === 0 && <EmptyRow colSpan={6} />}
          {agencies.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2.5 font-medium">{a.name}</td>
              <td className="px-4 py-2.5">{a.contact ?? "-"}</td>
              <td className="px-4 py-2.5">{a.phone ?? "-"}</td>
              <td className="px-4 py-2.5">{a.email ?? "-"}</td>
              <td className="px-4 py-2.5">{a.isVip ? <Badge status="CONFIRMED">VIP</Badge> : "-"}</td>
              <td className="px-4 py-2.5">{a._count.bookings}</td>
            </tr>
          ))}
        </Table>

        <Card title="เพิ่มเอเจนซี่">
          <ActionForm action={createAgency} submitLabel="บันทึกเอเจนซี่">
            <Field label="ชื่อเอเจนซี่"><input name="name" required className={inputClass} /></Field>
            <Field label="ผู้ติดต่อ"><input name="contact" className={inputClass} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="โทรศัพท์"><input name="phone" className={inputClass} /></Field>
              <Field label="อีเมล"><input name="email" type="email" className={inputClass} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isVip" /> เอเจนซี่ VIP</label>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
