import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, requireUser } from "@/lib/auth";
import { updateProject } from "@/lib/actions";
import { LOCATIONS, PROJECT_STATUS, PROJECT_TYPES } from "@/lib/constants";
import { Card, Field, PageHeader, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function EditProjectPage(props: PageProps<"/projects/[id]/edit">) {
  const user = await requireUser();
  if (!can.manageMaster(user)) notFound();
  const { id } = await props.params;
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) notFound();
  const locations = LOCATIONS.includes(project.location as (typeof LOCATIONS)[number]) ? LOCATIONS : [...LOCATIONS, project.location];

  return (
    <>
      <PageHeader title={`แก้ไขโครงการ: ${project.name}`} action={<Link href={`/projects/${id}`} className="text-sm text-zinc-600 hover:underline dark:text-zinc-300">← กลับ</Link>} />
      <Card className="max-w-lg">
        <ActionForm action={updateProject} submitLabel="บันทึกการแก้ไข">
          <input type="hidden" name="id" value={project.id} />
          <Field label="ชื่อโครงการ"><input name="name" required defaultValue={project.name} className={inputClass} /></Field>
          <Field label="ทำเล">
            <select name="location" defaultValue={project.location} className={inputClass}>
              {locations.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
          <Field label="ประเภท">
            <select name="type" defaultValue={project.type} className={inputClass}>
              {Object.entries(PROJECT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="สถานะ">
            <select name="status" defaultValue={project.status} className={inputClass}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="หมายเหตุ"><textarea name="note" rows={2} defaultValue={project.note ?? ""} className={inputClass} /></Field>
        </ActionForm>
      </Card>
    </>
  );
}
