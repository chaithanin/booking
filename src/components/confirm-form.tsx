"use client";

import type { ReactNode } from "react";

/** ฟอร์มที่ถามยืนยันก่อนส่ง (ใช้กับปุ่มลบ) */
export function ConfirmForm({
  action,
  message,
  children,
  className = "",
}: {
  action: (formData: FormData) => void | Promise<void>;
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={action}
      className={className}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </form>
  );
}
