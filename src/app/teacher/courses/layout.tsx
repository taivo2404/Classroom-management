import Link from "next/link";
import type { ReactNode } from "react";

export default function Layout({ children }: { children: ReactNode }) {
  return <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
    <nav className="mb-5 flex flex-wrap gap-4 text-sm font-medium text-primary">
      <Link href="/teacher" className="hover:underline">Trang giáo viên</Link>
      <Link href="/teacher/courses" className="hover:underline">Khóa học</Link>
    </nav>
    {children}
  </main>;
}
