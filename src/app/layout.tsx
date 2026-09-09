import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Booking for Sale",
  description: "ระบบจองยูนิตขาย — จัดการโครงการ ยูนิต ลูกค้า เอเจนซี่ และการจอง",
};

// แอปนี้อ่านข้อมูลจากฐานข้อมูลทุกครั้ง จึงไม่ prerender ตอน build
export const dynamic = "force-dynamic";

const nav = [
  { href: "/", label: "ภาพรวม" },
  { href: "/bookings", label: "การจอง" },
  { href: "/units", label: "ยูนิต" },
  { href: "/projects", label: "โครงการ" },
  { href: "/customers", label: "ลูกค้า" },
  { href: "/agencies", label: "เอเจนซี่" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Booking <span className="text-zinc-400">for Sale</span>
            </Link>
            <nav className="flex flex-wrap gap-1 text-sm">
              {nav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <Link
              href="/bookings/new"
              className="ml-auto rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
            >
              + จองยูนิต
            </Link>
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
