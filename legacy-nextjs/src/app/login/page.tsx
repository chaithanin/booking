import { login } from "@/lib/actions";
import { Card, Field, inputClass } from "@/components/ui";
import { ActionForm } from "@/components/action-form";

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  return (
    <div className="mx-auto mt-12 max-w-sm">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold">Booking <span className="text-zinc-400">for Sale</span></h1>
        <p className="mt-1 text-sm text-zinc-500">เข้าสู่ระบบเพื่อจัดการการจอง</p>
      </div>
      <Card>
        <ActionForm action={login} submitLabel="เข้าสู่ระบบ">
          <input type="hidden" name="next" value={next} />
          <Field label="ชื่อผู้ใช้"><input name="username" autoComplete="username" required autoFocus className={inputClass} /></Field>
          <Field label="รหัสผ่าน"><input name="password" type="password" autoComplete="current-password" required className={inputClass} /></Field>
        </ActionForm>
      </Card>
    </div>
  );
}
