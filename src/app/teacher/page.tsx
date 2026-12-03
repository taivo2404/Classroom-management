import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/sign-out-button";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { teacherOverview } from "@/server/reports";
import { requireTeacher } from "@/server/session";

export const metadata: Metadata = { title: "Tổng quan" };

export default function TeacherPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Đang tải…</p>}>
      <TeacherHome />
    </Suspense>
  );
}

async function TeacherHome() {
  const ctx = await requireTeacher();
  if (!ctx.workspace) redirect("/onboarding");
  const overview = await teacherOverview(await createClient(), ctx.workspace.id);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold tracking-tight text-primary">ClassHub</p>
          <h1 className="text-2xl font-semibold tracking-tight">{ctx.workspace.name}</h1>
          <p className="text-sm text-muted">
            {ctx.fullName ?? ctx.email} · địa chỉ <code>{ctx.workspace.slug}</code>
          </p>
        </div>
        <SignOutButton />
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lớp học</CardTitle>
            <CardDescription>{overview.classes} lớp đang hoạt động.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted"><Link href="/teacher/classes" className="font-medium text-primary hover:underline">Quản lý lớp</Link></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Khóa học</CardTitle>
            <CardDescription>{overview.courses} khóa học.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted"><Link href="/teacher/courses" className="font-medium text-primary hover:underline">Quản lý khóa học</Link></CardContent>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Card><CardHeader><CardTitle>Việc cần làm</CardTitle></CardHeader><CardContent className="grid gap-2">
          <Link href="/teacher/orders" className="text-primary hover:underline">{overview.orders} đơn chờ đối soát hoặc xác nhận</Link>
          <Link href="/teacher/classes" className="text-primary hover:underline">{overview.requests} yêu cầu tham gia chờ duyệt</Link>
          <Link href="/teacher/audit" className="text-primary hover:underline">Nhật ký thao tác</Link>
          {ctx.platformRole === "admin" && <Link href="/support" className="text-primary hover:underline">Cổng hỗ trợ</Link>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Lịch 7 ngày tới</CardTitle></CardHeader><CardContent>
          {!overview.schedule.length && <p className="text-muted">Chưa có buổi học sắp tới.</p>}
          <ul className="grid gap-2">{overview.schedule.map((item) => <li key={item.id}>
            <Link href={"/teacher/classes/" + item.class_id + "/schedule/" + item.id} className="text-primary hover:underline">{item.title}</Link>
            <p className="text-sm text-muted">{classDate.format(new Date(item.starts_at))}</p>
          </li>)}</ul>
        </CardContent></Card>
      </div>
    </main>
  );
}
