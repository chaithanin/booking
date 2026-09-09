import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createUnit } from "@/lib/actions";
import { PROJECT_STATUS, PROJECT_TYPES, UNIT_STATUS, UNIT_TYPES } from "@/lib/constants";
import { formatBaht, label } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Table, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function ProjectDetailPage(props: PageProps<"/projects/[id]">) {
  const { id } = await props.params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: { units: { orderBy: [{ floor: "asc" }, { unitNo: "asc" }] } },
  });
  if (!project) notFound();

  return (
    <>
      <PageHeader
        title={project.name}
        subtitle={`${project.location} · ${label(PROJECT_TYPES, project.type)} · ${label(PROJECT_STATUS, project.status)}${project.note ? ` · ${project.note}` : ""}`}
        action={<Link href="/projects" className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← กลับไปหน้าโครงการ</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table headers={["ห้อง", "ชั้น", "ประเภท", "ขนาด (ตร.ม.)", "วิว", "ราคา", "สถานะ", ""]}>
          {project.units.length === 0 && <EmptyRow colSpan={8} text="ยังไม่มียูนิตในโครงการนี้" />}
          {project.units.map((u) => (
            <tr key={u.id}>
              <td className="px-4 py-2.5 font-medium">{u.unitNo}</td>
              <td className="px-4 py-2.5">{u.floor ?? "-"}</td>
              <td className="px-4 py-2.5">{label(UNIT_TYPES, u.unitType)}</td>
              <td className="px-4 py-2.5">{u.sizeSqm ?? "-"}</td>
              <td className="px-4 py-2.5">{u.view ?? "-"}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatBaht(u.price)}</td>
              <td className="px-4 py-2.5"><Badge status={u.status}>{label(UNIT_STATUS, u.status)}</Badge></td>
              <td className="px-4 py-2.5 text-right">
                {u.status === "AVAILABLE" && (
                  <Link href={`/bookings/new?unitId=${u.id}`} className="text-sm font-medium hover:underline">จอง</Link>
                )}
              </td>
            </tr>
          ))}
        </Table>

        <Card title="เพิ่มยูนิต">
          <ActionForm action={createUnit} submitLabel="บันทึกยูนิต">
            <input type="hidden" name="projectId" value={project.id} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="เลขห้อง"><input name="unitNo" required className={inputClass} /></Field>
              <Field label="ชั้น"><input name="floor" type="number" min={0} className={inputClass} /></Field>
            </div>
            <Field label="ประเภทห้อง">
              <select name="unitType" className={inputClass}>
                {Object.entries(UNIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ขนาด (ตร.ม.)"><input name="sizeSqm" type="number" step="0.01" min={0} className={inputClass} /></Field>
              <Field label="ราคา (บาท)"><input name="price" type="number" min={1} required className={inputClass} /></Field>
            </div>
            <Field label="วิว"><input name="view" placeholder="เช่น Sea view, Pool view" className={inputClass} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
