import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { saveSessionAction } from "@/actions/schedule";
import { SaveForm } from "@/components/classes/save-form";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { localDateTime, sessionLabels } from "@/lib/validation/schedule";
import { getClass } from "@/server/classes";
import { scheduleForClass } from "@/server/schedule";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string }>;
type Session = Awaited<ReturnType<typeof scheduleForClass>>[number];
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải lịch…</p>}><Schedule params={params} /></Suspense>;
}
async function Schedule({ params }: { params: Params }) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success) notFound();
  const client = await createClient();
  const classroom = await getClass(client, workspace, classId);
  if (!classroom) notFound();
  const sessions = await scheduleForClass(client, workspace, classId);
  const base = "/teacher/classes/" + classId;
  return <div className="grid gap-5">
    <Link href={base} className="text-primary hover:underline">{classroom.name}</Link>
    <h1 className="text-2xl font-semibold">Lịch học và điểm danh</h1>
    {!sessions.length && <p className="text-muted">Chưa có buổi học.</p>}
    {sessions.map((session) => <section key={session.id} className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">{session.title}</h2>
      <p>{classDate.format(new Date(session.starts_at))} – {classDate.format(new Date(session.ends_at))} · {sessionLabels[session.status]}</p>
      <Link href={base + "/schedule/" + session.id} className="text-primary hover:underline">Mở bảng điểm danh</Link>
      <details><summary className="cursor-pointer">Sửa buổi học</summary><SessionForm classId={classId} existing={session} /></details>
    </section>)}
    {classroom.status === "active" && <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Tạo buổi học</h2><SessionForm classId={classId} />
    </section>}
  </div>;
}

function SessionForm({ classId, existing }: { classId: string; existing?: Session }) {
  return <SaveForm action={saveSessionAction.bind(null, classId, existing?.id ?? null)} label={existing ? "Lưu buổi học" : "Tạo buổi học"}>
    <label className="grid gap-1">Tên buổi<Input name="title" defaultValue={existing?.title} maxLength={160} required /></label>
    <label className="grid gap-1">Bắt đầu (giờ Việt Nam)<Input name="starts_at" type="datetime-local" defaultValue={localDateTime(existing?.starts_at)} required /></label>
    <label className="grid gap-1">Kết thúc (giờ Việt Nam)<Input name="ends_at" type="datetime-local" defaultValue={localDateTime(existing?.ends_at)} required /></label>
    <label className="grid gap-1">Trạng thái<select name="status" defaultValue={existing?.status ?? "scheduled"} className="rounded-lg border border-border bg-card p-2">
      {Object.entries(sessionLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
    </select></label>
  </SaveForm>;
}
