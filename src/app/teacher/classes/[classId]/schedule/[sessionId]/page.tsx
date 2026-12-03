import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { markAttendanceAction } from "@/actions/schedule";
import { SaveForm } from "@/components/classes/save-form";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { attendanceLabels } from "@/lib/validation/schedule";
import { sessionRoster } from "@/server/schedule";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string; sessionId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải điểm danh…</p>}><Attendance params={params} /></Suspense>;
}
async function Attendance({ params }: { params: Params }) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { classId, sessionId } = await params;
  if (![classId, sessionId].every((value) => idSchema.safeParse(value).success)) notFound();
  const data = await sessionRoster(await createClient(), workspace, classId, sessionId);
  if (!data) notFound();
  return <div className="grid gap-4">
    <Link href={"/teacher/classes/" + classId + "/schedule"} className="text-primary hover:underline">Lịch học</Link>
    <h1 className="text-2xl font-semibold">Điểm danh · {data.session.title}</h1>
    <p>{classDate.format(new Date(data.session.starts_at))}</p>
    {!data.roster.length && <p className="text-muted">Chưa có thành viên để điểm danh.</p>}
    {data.roster.map((member) => <section key={member.student_id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">{member.students.full_name}</h2>
      <p className="text-sm text-muted">{member.marked ? attendanceLabels[member.marked.status] : "Chưa điểm danh"}</p>
      {data.session.status !== "cancelled" && <SaveForm action={markAttendanceAction.bind(null, classId, sessionId, member.student_id)} label="Lưu điểm danh">
        <label className="grid gap-1">Trạng thái<select name="status" className="rounded-lg border border-border bg-card p-2" defaultValue={member.marked?.status ?? "present"}>
          {Object.entries(attendanceLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
        </select></label>
        <label className="grid gap-1">Ghi chú<Input name="note" maxLength={500} defaultValue={member.marked?.note ?? ""} /></label>
      </SaveForm>}
    </section>)}
  </div>;
}
