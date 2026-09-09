import { requireUser } from "@/lib/auth";
import { changePassword } from "@/lib/actions";
import { ROLES } from "@/lib/constants";
import { Card, Field, PageHeader, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="บัญชีของฉัน" subtitle={`${user.name} · @${user.username} · ${ROLES[user.role]}`} />
      <Card title="เปลี่ยนรหัสผ่าน" className="max-w-md">
        <ActionForm action={changePassword} submitLabel="เปลี่ยนรหัสผ่าน">
          <Field label="รหัสผ่านปัจจุบัน"><input name="current" type="password" autoComplete="current-password" required className={inputClass} /></Field>
          <Field label="รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)"><input name="password" type="password" autoComplete="new-password" required minLength={8} className={inputClass} /></Field>
          <Field label="ยืนยันรหัสผ่านใหม่"><input name="confirm" type="password" autoComplete="new-password" required className={inputClass} /></Field>
        </ActionForm>
      </Card>
    </>
  );
}
