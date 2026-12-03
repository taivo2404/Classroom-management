import Link from "next/link";
import { Suspense } from "react";
import { redeemInviteAction } from "@/actions/participation";
import { SaveForm } from "@/components/classes/save-form";
import { SignOutButton } from "@/components/sign-out-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { studentLibrary } from "@/server/participation";
import { requireStudent } from "@/server/session";

type Query = Promise<{ joined?: string }>;
export default function Page({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<p className="p-8">Đang tải…</p>}><StudentHome searchParams={searchParams} /></Suspense>;
}

async function StudentHome({ searchParams }: { searchParams: Query }) {
  const session = await requireStudent();
  const library = await studentLibrary(await createClient());
  const { joined } = await searchParams;
  return <main className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-5 px-4 py-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Xin chào, {session.fullName ?? session.email}</h1>
      <SignOutButton />
    </header>
    <nav className="flex gap-4 text-primary"><Link href="/student/catalog">Khám phá khóa học</Link><Link href="/student/orders">Đơn của tôi</Link></nav>
    <Card><CardHeader><CardTitle>Tham gia bằng mã lớp</CardTitle></CardHeader><CardContent className="grid gap-3">
      {joined === "yes" && <p role="status">Bạn đã tham gia lớp.</p>}
      {joined === "pending" && <p role="status">Đã gửi yêu cầu. Giáo viên sẽ duyệt.</p>}
      <SaveForm action={redeemInviteAction} label="Tham gia">
        <label className="grid gap-1">Mã lớp<Input name="code" maxLength={8} autoComplete="off" required /></label>
      </SaveForm>
      {library.requests.length > 0 && <ul aria-label="Yêu cầu tham gia gần đây" className="grid gap-1 text-sm text-muted">
        {library.requests.map((request) => <li key={request.id}>
          {classDate.format(new Date(request.created_at))} · {{
            pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Đã từ chối", cancelled: "Đã hủy",
          }[request.status]}
        </li>)}
      </ul>}
    </CardContent></Card>
    <div className="grid gap-4 sm:grid-cols-2">
      <Card><CardHeader><CardTitle>Lớp của tôi</CardTitle></CardHeader><CardContent>
        <ul className="grid gap-3">{library.classes.map((classroom) => <li key={classroom.id}>
          <Link className="text-primary hover:underline" href={"/student/classes/" + classroom.id}>{classroom.name}</Link>
        </li>)}</ul>
        {!library.classes.length && <p className="text-sm text-muted">Bạn chưa tham gia lớp nào.</p>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Khóa học của tôi</CardTitle></CardHeader><CardContent>
        <ul className="grid gap-3">{library.courses.map((course) => <li key={course.id}>
          <Link className="text-primary hover:underline" href={"/student/courses/" + course.id}>{course.title}</Link>
          <p className="text-sm text-muted">{course.expires ? "Đến " + classDate.format(new Date(course.expires)) : "Không hết hạn"}</p>
        </li>)}</ul>
        {!library.courses.length && <p className="text-sm text-muted">Bạn chưa có quyền học khóa nào.</p>}
      </CardContent></Card>
    </div>
  </main>;
}
