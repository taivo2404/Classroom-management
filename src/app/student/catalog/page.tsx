import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { catalog } from "@/server/commerce";
import { requireStudent } from "@/server/session";

export default function Page() {
  return <Suspense fallback={<p>Đang tải danh mục…</p>}><Catalog /></Suspense>;
}
async function Catalog() {
  await requireStudent();
  const { courses } = await catalog(await createClient());
  return <main className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-5 px-4 py-8">
    <Link href="/student" className="text-primary hover:underline">Trang học sinh</Link>
    <h1 className="text-2xl font-semibold">Khám phá khóa học</h1>
    {!courses.length && <p className="text-muted">Chưa có khóa nào mở bán.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">{courses.map((course) => <li key={course.id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
      <Link href={"/student/catalog/" + course.id} className="break-words font-semibold text-primary hover:underline">{course.title}</Link>
      {course.category && <p className="text-sm text-muted">{course.category}</p>}
      {course.description && <p className="line-clamp-3 break-words">{course.description}</p>}
    </li>)}</ul>
  </main>;
}
