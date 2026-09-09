"use client";

import { useActionState } from "react";
import type { ReactNode } from "react";
import type { ActionState } from "@/lib/actions";
import { Alert } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

/** ฟอร์มมาตรฐานที่ผูกกับ server action และแสดงผลลัพธ์/ข้อผิดพลาด */
export function ActionForm({
  action,
  submitLabel,
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-4">
      {children}
      <Alert state={state} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
