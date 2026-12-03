import Link from "next/link";
import type { ReactNode } from "react";

export default function ClassLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <Link href="/teacher" className="text-sm font-semibold text-primary hover:underline">ClassHub · Trang giáo viên</Link>
      <div className="mt-5">{children}</div>
    </main>
  );
}
