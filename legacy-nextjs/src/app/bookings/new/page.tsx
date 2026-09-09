import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { createBooking } from "@/lib/actions";
import { UNIT_TYPES } from "@/lib/constants";
import { formatBaht, label } from "@/lib/format";
import { Card, Field, PageHeader, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { UnitPicker } from "./unit-picker";

export default async function NewBookingPage(props: PageProps<"/bookings/new">) {
  const sp = await props.searchParams;
  const preselectedUnitId = typeof sp.unitId === "string" ? sp.unitId : "";
  const preselectedCustomerId = typeof sp.customerId === "string" ? sp.customerId : "";

  const [units, customers, agencies] = await Promise.all([
    prisma.unit.findMany({
      where: { status: "AVAILABLE" },
      include: { project: { select: { name: true } } },
      orderBy: [{ project: { name: "asc" } }, { unitNo: "asc" }],
    }),
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.agency.findMany({ orderBy: { name: "asc" } }),
  ]);

  const unitOptions = units.map((u) => ({
    id: u.id,
    label: `${u.project.name} · ${u.unitNo} · ${label(UNIT_TYPES, u.unitType)} · ${formatBaht(u.price)}`,
    price: u.price,
  }));

  return (
    <>
      <PageHeader
        title="จองยูนิต"
        subtitle="เลือกยูนิตที่ว่าง ระบุลูกค้าและเอเจนซี่ แล้วบันทึกราคาที่ตกลง"
        action={<Link href="/bookings" className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← กลับไปหน้าการจอง</Link>}
      />
      <Card className="max-w-2xl">
        {units.length === 0 ? (
          <p className="text-sm text-zinc-500">ไม่มียูนิตว่างให้จอง — <Link href="/projects" className="underline">เพิ่มยูนิตในโครงการ</Link> ก่อน</p>
        ) : customers.length === 0 ? (
          <p className="text-sm text-zinc-500">ยังไม่มีข้อมูลลูกค้า — <Link href="/customers" className="underline">เพิ่มลูกค้า</Link> ก่อนทำการจอง</p>
        ) : (
          <ActionForm action={createBooking} submitLabel="บันทึกการจอง">
            <UnitPicker units={unitOptions} defaultUnitId={preselectedUnitId} />
            <Field label="ลูกค้า">
              <select name="customerId" required defaultValue={preselectedCustomerId} className={inputClass}>
                <option value="">— เลือกลูกค้า —</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.nationality ? ` (${c.nationality})` : ""}</option>)}
              </select>
            </Field>
            <Field label="เอเจนซี่ (ถ้ามี)">
              <select name="agencyId" className={inputClass}>
                <option value="">— ไม่ผ่านเอเจนซี่ —</option>
                {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isVip ? " ★" : ""}</option>)}
              </select>
            </Field>
            <Field label="เงินจอง (บาท)"><input name="deposit" type="number" min={0} defaultValue={0} className={inputClass} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sales Rep"><input name="salesRep" className={inputClass} /></Field>
              <Field label="Closer"><input name="closer" className={inputClass} /></Field>
            </div>
            <Field label="หมายเหตุ / ข้อเสนอพิเศษ"><textarea name="note" rows={3} placeholder="เช่น cashback, ส่วนลด, เงื่อนไขพิเศษ" className={inputClass} /></Field>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
