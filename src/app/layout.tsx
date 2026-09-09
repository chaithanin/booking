import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser, can } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { ROLES } from "@/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  title: "Booking for Sale",
  description: "ระบบจองยูนิตขาย — จัดการโครงการ ยูนิต ลูกค้า เอเจนซี่ และการจอง",
};

// แอปนี้อ่านข้อมูลจากฐานข้อมูลทุกครั้ง จึงไม่ prerender ตอน build
export const dynamic = "force-dynamic";

const navItem =
  "rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();

  const nav = [
    { href: "/", label: "ภาพรวม" },
    { href: "/bookings", label: "การจอง" },
    { href: "/followups", label: "ติดตาม" },
    { href: "/units", label: "ยูนิต" },
    { href: "/projects", label: "โครงการ" },
    { href: "/customers", label: "ลูกค้า" },
    { href: "/agencies", label: "เอเจนซี่" },
    ...(can.viewReports(user) ? [{ href: "/reports/commissions", label: "รายงาน" }] : []),
    ...(can.manageUsers(user) ? [{ href: "/users", label: "ผู้ใช้" }] : []),
  ];

  return (
    <html lang="th" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Booking <span className="text-zinc-400">for Sale</span>
            </Link>
            {user && (
              <>
                <nav className="flex flex-wrap gap-1 text-sm">
                  {nav.map((item) => (
                    <Link key={item.href} href={item.href} className={navItem}>{item.label}</Link>
                  ))}
                </nav>
                <div className="ml-auto flex items-center gap-3 text-sm">
                  <Link
                    href="/bookings/new"
                    className="rounded-lg bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    + จองยูนิต
                  </Link>
                  <Link href="/account" className="text-zinc-600 hover:underline dark:text-zinc-300" title={ROLES[user.role]}>
                    {user.name} <span className="text-xs text-zinc-400">({ROLES[user.role]})</span>
                  </Link>
                  <form action={logout}>
                    <button type="submit" className="text-zinc-500 hover:underline">ออกจากระบบ</button>
                  </form>
                </div>
              </>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-zinc-200 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800">
          Booking for Sale · ระบบจองยูนิตขาย
        </footer>
      </body>
    </html>
  );
}
