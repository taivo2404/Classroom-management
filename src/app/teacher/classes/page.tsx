import Link from "next/link";
import { Suspense } from "react";
import { ClassForm } from "@/components/classes/class-form";
import { Pagination } from "@/components/classes/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { listClasses } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

type Search = Promise<{ q?: string | string[]; status?: string; page?: string }>;

export default function ClassesPage({ searchParams }: { searchParams: Search }) {
  return <Suspense fallback={<p>Đang tải danh sách lớp…</p>}><ClassList searchParams={searchParams} /></Suspense>;
}

async function ClassList({ searchParams }: { searchParams: Search }) {
  const workspace = await requireTeacherWorkspace();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 160) : "";
  const status = params.status === "archived" || params.status === "all" ? params.status : "active";
  const page = /^\d{1,7}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const { classes, hasNext } = await listClasses(await createClient(), workspace.id, status, q, page);
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Lớp học</h1>
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Tên lớp<Input name="q" type="search" defaultValue={q} maxLength={160} /></label>
        <label className="grid gap-1 text-sm">Trạng thái
          <select name="status" defaultValue={status} className="h-10 rounded-lg border border-border bg-card px-2">
            <option value="active">Hoạt động</option>
            <option value="archived">Đã lưu trữ</option>
            <option value="all">Tất cả</option>
          </select>
        </label>
        <Button type="submit" variant="outline">Tìm lớp</Button>
      </form>
      {classes.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {classes.map((item) => (
            <li key={item.id} className="min-w-0 rounded-xl border border-border bg-card p-4">
              <Link href={"/teacher/classes/" + item.id} className="break-words font-semibold text-primary hover:underline">{item.name}</Link>
              <p className="text-sm text-muted">{item.status === "active" ? "Hoạt động" : "Đã lưu trữ"} · {item.capacity === null ? "Không giới hạn sĩ số" : "Tối đa " + item.capacity + " học sinh"}</p>
              {item.description && <p className="mt-2 line-clamp-2 break-words text-sm">{item.description}</p>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">Không tìm thấy lớp.</p>}
      <Pagination page={page} hasNext={hasNext} query={{ q, status }} />
      <Card>
        <CardHeader><CardTitle>Tạo lớp</CardTitle></CardHeader>
        <CardContent><ClassForm /></CardContent>
      </Card>
    </div>
  );
}
