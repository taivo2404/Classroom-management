import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { assignFromCourseAction, manualAccessAction } from "@/actions/reports";
import { SaveForm } from "@/components/classes/save-form";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getCourse } from "@/server/courses";
import { courseReport } from "@/server/reports";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ courseId: string }>;
const sources = { class: "Theo lớp", manual: "Thủ công", purchase: "Mua gói" };
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải quyền học…</p>}><Access params={params} /></Suspense>;
}
async function Access({ params }: { params: Params }) {
  const { id } = await requireTeacherWorkspace();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const course = await getCourse(client, id, courseId);
  if (!course) notFound();
  const { progress, grants, links, classes, students } = await courseReport(client, id, courseId);
  const available = classes.filter((item) => item.status === "active" && !links.some((link) => link.class_id === item.id));
  return <div className="grid gap-5">
    <Link href={"/teacher/courses/" + courseId} className="text-primary hover:underline">{course.title}</Link>
    <h1 className="text-2xl font-semibold">Lớp, học viên và tiến độ</h1>
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Lớp đang dùng khóa học</h2>
      {!links.length && <p className="text-muted">Chưa gắn vào lớp.</p>}
      {links.map((link) => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2">
        <span>{classes.find((item) => item.id === link.class_id)?.name ?? "Lớp không còn hiển thị"}</span>
        <SaveForm action={assignFromCourseAction.bind(null, courseId, true)} label="Gỡ khỏi lớp">
          <input type="hidden" name="class" value={link.class_id} /><input type="hidden" name="link" value={link.id} />
        </SaveForm>
      </div>)}
      {available.length > 0 && <SaveForm action={assignFromCourseAction.bind(null, courseId, false)} label="Gắn vào lớp">
        <label className="grid gap-1">Lớp<select className="rounded-lg border border-border bg-card p-2" name="class">
          {available.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </SaveForm>}
    </section>
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Tiến độ học viên</h2>
      {!progress.length && <p className="text-muted">Chưa có học viên.</p>}
      {progress.map((item) => <article key={item.student_id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">{item.full_name}</h3>
        <p>{item.has_access ? "Có quyền học" : "Hiện không có quyền học"} · {item.started} bài đã bắt đầu · {item.completed}/{item.lessons} hoàn thành
          {item.lessons > 0 && " (" + Math.round(item.completed * 100 / item.lessons) + "%)"}</p>
        {grants.filter((grant) => grant.student_id === item.student_id).map((grant) => <details key={grant.id}>
          <summary className="cursor-pointer text-sm">{sources[grant.source]} · {grant.status === "active" ? "Đã cấp" : "Đã thu hồi"}
            {grant.expires_at && " · Đến " + classDate.format(new Date(grant.expires_at))}</summary>
          {grant.status === "active" && <SaveForm action={manualAccessAction.bind(null, courseId, true)} label="Thu hồi quyền này">
            <input type="hidden" name="target" value={grant.id} /><label className="grid gap-1">Lý do<Input name="reason" maxLength={500} required /></label>
          </SaveForm>}
        </details>)}
      </article>)}
    </section>
    {students.length > 0 && <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Cấp quyền thủ công</h2>
      <SaveForm action={manualAccessAction.bind(null, courseId, false)} label="Cấp quyền">
        <label className="grid gap-1">Học sinh<select className="rounded-lg border border-border bg-card p-2" name="target">
          {students.map((student) => <option key={student.id} value={student.id}>{student.full_name}{student.student_code && " · " + student.student_code}</option>)}
        </select></label>
        <label className="grid gap-1">Số ngày truy cập<Input type="number" name="days" min={1} max={9999} placeholder="Không hết hạn" /></label>
        <label className="grid gap-1">Lý do<Input name="reason" maxLength={500} required /></label>
      </SaveForm>
    </section>}
  </div>;
}
