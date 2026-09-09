import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, requireUser } from "@/lib/auth";
import { deleteUnit, updateUnit } from "@/lib/actions";
import { UNIT_STATUS, UNIT_TYPES } from "@/lib/constants";
import { label } from "@/lib/format";
import { Badge, Card, Field, PageHeader, dangerButtonClass, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";

export default async function EditUnitPage(props: PageProps<"/projects/[id]/units/[unitId]/edit">) {
  const user = await requireUser();
  if (!can.manageMaster(user)) notFound();
  const { id, unitId } = await props.params;
  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    include: { project: true, _count: { select: { bookings: true } } },
  });
  if (!unit || unit.projectId !== id) notFound();

  return (
    <>
      <PageHeader
        title={`แก้ไขยูนิต ${unit.unitNo}`}
        subtitle={unit.project.name}
        action={<Link href={`/projects/${id}`} className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← กลับ</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Card>
          <ActionForm action={updateUnit} submitLabel="บันทึกการแก้ไข">
            <input type="hidden" name="id" value={unit.id} />
            <input type="hidden" name="projectId" value={unit.projectId} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="เลขห้อง"><input name="unitNo" required defaultValue={unit.unitNo} className={inputClass} /></Field>
              <Field label="ชั้น"><input name="floor" type="number" min={0} defaultValue={unit.floor ?? ""} className={inputClass} /></Field>
            </div>
            <Field label="ประเภทห้อง">
              <select name="unitType" defaultValue={unit.unitType} className={inputClass}>
                {Object.entries(UNIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ขนาด (ตร.ม.)"><input name="sizeSqm" type="number" step="0.01" min={0} defaultValue={unit.sizeSqm ?? ""} className={inputClass} /></Field>
              <Field label="ราคา (บาท)"><input name="price" type="number" min={1} required defaultValue={unit.price} className={inputClass} /></Field>
            </div>
            <Field label="วิว"><input name="view" defaultValue={unit.view ?? ""} className={inputClass} /></Field>
          </ActionForm>
        </Card>
        <Card title="สถานะและการลบ">
          <p className="text-sm">สถานะปัจจุบัน: <Badge status={unit.status}>{label(UNIT_STATUS, unit.status)}</Badge></p>
          <p className="mt-1 text-sm text-zinc-500">สถานะยูนิตเปลี่ยนอัตโนมัติตามการจอง ไม่สามารถแก้โดยตรงได้</p>
          <p className="mt-3 text-sm text-zinc-500">การจองที่เกี่ยวข้อง: {unit._count.bookings} รายการ</p>
          {unit._count.bookings === 0 ? (
            <ConfirmForm action={deleteUnit} message={`ลบยูนิต ${unit.unitNo}?`} className="mt-4">
              <input type="hidden" name="id" value={unit.id} />
              <button type="submit" className={dangerButtonClass}>ลบยูนิตนี้</button>
            </ConfirmForm>
          ) : (
            <p className="mt-4 text-xs text-zinc-500">ลบไม่ได้เพราะมีประวัติการจอง</p>
          )}
        </Card>
      </div>
    </>
  );
}
