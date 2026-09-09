import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { UNIT_STATUS, UNIT_TYPES } from "@/lib/constants";
import { formatBaht, label } from "@/lib/format";
import { Badge, EmptyRow, PageHeader, Table, inputClass } from "@/components/ui";

export default async function UnitsPage(props: PageProps<"/units">) {
  const sp = await props.searchParams;
  const status = typeof sp.status === "string" && sp.status in UNIT_STATUS ? sp.status : "";
  const projectId = typeof sp.projectId === "string" ? sp.projectId : "";

  const [units, projects] = await Promise.all([
    prisma.unit.findMany({
      where: { ...(status && { status }), ...(projectId && { projectId }) },
      include: { project: true },
      orderBy: [{ project: { name: "asc" } }, { floor: "asc" }, { unitNo: "asc" }],
    }),
    prisma.project.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <PageHeader title="ยูนิต" subtitle={`พบ ${units.length} ยูนิต`} />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-600 dark:text-zinc-300">สถานะ</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">ทั้งหมด</option>
            {Object.entries(UNIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-zinc-600 dark:text-zinc-300">โครงการ</span>
          <select name="projectId" defaultValue={projectId} className={inputClass}>
            <option value="">ทั้งหมด</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">กรอง</button>
      </form>

      <Table headers={["โครงการ", "ห้อง", "ชั้น", "ประเภท", "ตร.ม.", "ราคา", "สถานะ", ""]}>
        {units.length === 0 && <EmptyRow colSpan={8} />}
        {units.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-2.5">
              <Link href={`/projects/${u.projectId}`} className="hover:underline">{u.project.name}</Link>
            </td>
            <td className="px-4 py-2.5 font-medium">{u.unitNo}</td>
            <td className="px-4 py-2.5">{u.floor ?? "-"}</td>
            <td className="px-4 py-2.5">{label(UNIT_TYPES, u.unitType)}</td>
            <td className="px-4 py-2.5">{u.sizeSqm ?? "-"}</td>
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
    </>
  );
}
