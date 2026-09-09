import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, requireUser } from "@/lib/auth";
import { createUser, deleteUser } from "@/lib/actions";
import { ROLES } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { Badge, Card, EmptyRow, Field, PageHeader, Table, dangerButtonClass, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";

export default async function UsersPage() {
  const me = await requireUser();
  if (!can.manageUsers(me)) notFound();
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });

  return (
    <>
      <PageHeader title="ผู้ใช้งาน" subtitle="สิทธิ์: ผู้ดูแลระบบแก้ไข/ลบข้อมูลหลักและจัดการผู้ใช้ · Closer เปลี่ยนสถานะการจองและดูรายงาน · Sales Rep เพิ่มลูกค้า/การจอง/ติดตาม" />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table headers={["ชื่อ", "ชื่อผู้ใช้", "บทบาท", "สร้างเมื่อ", ""]}>
          {users.length === 0 && <EmptyRow colSpan={5} />}
          {users.map((u) => (
            <tr key={u.id}>
              <td className="px-4 py-2.5 font-medium">{u.name}{u.id === me.id && <span className="ml-2 text-xs text-zinc-400">(คุณ)</span>}</td>
              <td className="px-4 py-2.5">@{u.username}</td>
              <td className="px-4 py-2.5"><Badge status={u.role === "ADMIN" ? "CONFIRMED" : u.role === "CLOSER" ? "COMPLETED" : "PENDING"}>{ROLES[u.role as keyof typeof ROLES] ?? u.role}</Badge></td>
              <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(u.createdAt)}</td>
              <td className="px-4 py-2.5 text-right">
                {u.id !== me.id && (
                  <ConfirmForm action={deleteUser} message={`ลบผู้ใช้ ${u.username}?`}>
                    <input type="hidden" name="id" value={u.id} />
                    <button type="submit" className={dangerButtonClass}>ลบ</button>
                  </ConfirmForm>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <Card title="เพิ่มผู้ใช้">
          <ActionForm action={createUser} submitLabel="บันทึกผู้ใช้">
            <Field label="ชื่อที่แสดง"><input name="name" required className={inputClass} /></Field>
            <Field label="ชื่อผู้ใช้ (a-z 0-9)"><input name="username" required minLength={3} pattern="[a-z0-9_.\-]+" className={inputClass} /></Field>
            <Field label="รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)"><input name="password" type="password" required minLength={8} className={inputClass} /></Field>
            <Field label="บทบาท">
              <select name="role" defaultValue="SALES" className={inputClass}>
                {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
