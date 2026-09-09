import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { createProject } from "@/lib/actions";
import { LOCATIONS, PROJECT_STATUS, PROJECT_TYPES } from "@/lib/constants";
import { label } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Table, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function ProjectsPage() {
  const projects = await prisma.project.findMany({
    orderBy: { createdAt: "desc" },
    include: { units: { select: { status: true } } },
  });

  return (
    <>
      <PageHeader title="โครงการ" subtitle="รายชื่อโครงการทั้งหมดและจำนวนยูนิต" />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table headers={["โครงการ", "ทำเล", "ประเภท", "ยูนิตว่าง / ทั้งหมด", "สถานะ"]}>
          {projects.length === 0 && <EmptyRow colSpan={5} text="ยังไม่มีโครงการ — เพิ่มโครงการแรกจากฟอร์มด้านขวา" />}
          {projects.map((p) => {
            const available = p.units.filter((u) => u.status === "AVAILABLE").length;
            return (
              <tr key={p.id}>
                <td className="px-4 py-2.5">
                  <Link href={`/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                </td>
                <td className="px-4 py-2.5">{p.location}</td>
                <td className="px-4 py-2.5">{label(PROJECT_TYPES, p.type)}</td>
                <td className="px-4 py-2.5">{available} / {p.units.length}</td>
                <td className="px-4 py-2.5"><Badge status={p.status}>{label(PROJECT_STATUS, p.status)}</Badge></td>
              </tr>
            );
          })}
        </Table>

        <Card title="เพิ่มโครงการ">
          <ActionForm action={createProject} submitLabel="บันทึกโครงการ">
            <Field label="ชื่อโครงการ"><input name="name" required className={inputClass} /></Field>
            <Field label="ทำเล">
              <select name="location" className={inputClass}>
                {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </Field>
            <Field label="ประเภท">
              <select name="type" className={inputClass}>
                {Object.entries(PROJECT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="สถานะ">
              <select name="status" className={inputClass}>
                {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="หมายเหตุ"><textarea name="note" rows={2} className={inputClass} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
