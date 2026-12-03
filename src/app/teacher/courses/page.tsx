import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/classes/pagination";
import { CourseForm } from "@/components/courses/course-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { publication, publicationLabels } from "@/lib/validation/courses";
import { listCourses } from "@/server/courses";
import { requireTeacherWorkspace } from "@/server/session";

type Query = Promise<Record<string, string | string[] | undefined>>;

export default function Page({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<p>Đang tải khóa học…</p>}><CourseList searchParams={searchParams} /></Suspense>;
}

async function CourseList({ searchParams }: { searchParams: Query }) {
  const workspace = await requireTeacherWorkspace();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 160) : "";
  const category = typeof params.category === "string" ? params.category.trim().slice(0, 80) : "";
  const status = publication.safeParse(params.status).data ?? "";
  const page = typeof params.page === "string" && /^\d{1,7}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  const { courses, hasNext } = await listCourses(await createClient(), workspace.id, q, category, status, page);
  return <div className="grid gap-5">
    <h1 className="text-2xl font-semibold">Khóa học</h1>
    <form className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Tìm theo tên<Input name="q" type="search" defaultValue={q} maxLength={160} /></label>
      <label className="grid gap-1 text-sm">Phân loại<Input name="category" defaultValue={category} maxLength={80} /></label>
      <label className="grid gap-1 text-sm">Trạng thái
        <select name="status" defaultValue={status} className="h-10 rounded-lg border border-border bg-card px-2">
          <option value="">Tất cả</option>
          {publication.options.map((value) => <option key={value} value={value}>{publicationLabels[value]}</option>)}
        </select>
      </label>
      <Button variant="outline" type="submit">Tìm khóa học</Button>
    </form>
    {courses.length > 0 ? <ul className="grid gap-3 sm:grid-cols-2">
      {courses.map((course) => <li key={course.id} className="min-w-0 rounded-xl border border-border bg-card p-4">
        <Link className="break-words font-semibold text-primary hover:underline" href={"/teacher/courses/" + course.id}>{course.title}</Link>
        <p className="text-sm text-muted">{publicationLabels[course.status]}{course.category ? " · " + course.category : ""}</p>
      </li>)}
    </ul> : <p className="text-sm text-muted">Không tìm thấy khóa học.</p>}
    <Pagination page={page} hasNext={hasNext} query={{ q, category, status }} />
    <Card><CardHeader><CardTitle>Tạo khóa học</CardTitle></CardHeader><CardContent><CourseForm /></CardContent></Card>
  </div>;
}
