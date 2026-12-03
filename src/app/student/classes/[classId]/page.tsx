import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { studentClass } from "@/server/learning";
import { requireStudent } from "@/server/session";

type Params = Promise<{ classId: string }>;
const attendance = { present: "Có mặt", absent: "Vắng", late: "Đi muộn", excused: "Vắng có phép" };
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải lớp…</p>}><ClassPage params={params} /></Suspense>;
}
async function ClassPage({ params }: { params: Params }) {
  await requireStudent();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success) notFound();
  const data = await studentClass(await createClient(), classId);
  if (!data) notFound();
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/student" className="text-primary hover:underline">Lớp của tôi</Link>
    <h1 className="text-2xl font-semibold">{data.classroom.name}</h1>
    <p>{data.classroom.description}</p>
    <h2 className="text-lg font-semibold">Lịch và điểm danh</h2>
    {!data.schedule.length && <p className="text-muted">Chưa có buổi học.</p>}
    <ul className="grid gap-3">{data.schedule.map((session) => {
      const record = data.attendance.find((item) => item.session_id === session.id);
      return <li key={session.id} className="rounded-xl border border-border bg-card p-4">
        <p className="font-semibold">{session.title}</p>
        <p>{classDate.format(new Date(session.starts_at))} – {classDate.format(new Date(session.ends_at))}</p>
        <p className="text-sm text-muted">{session.status === "cancelled" ? "Đã hủy" : record ? attendance[record.status] : "Chưa điểm danh"}</p>
      </li>;
    })}</ul>
  </main>;
}
