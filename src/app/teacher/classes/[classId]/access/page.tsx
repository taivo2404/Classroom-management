import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TeacherForm } from "@/components/classes/teacher-form";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { classParticipation } from "@/server/participation";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải…</p>}><Access params={params} /></Suspense>;
}

async function Access({ params }: { params: Params }) {
  const { id } = await requireTeacherWorkspace();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success) notFound();
  const client = await createClient();
  const classroom = await getClass(client, id, classId);
  if (!classroom) notFound();
  const { courses, links, codes, requests, students } = await classParticipation(client, id, classId);
  const available = courses.filter((course) => !links.some((link) => link.course_id === course.id));
  return <div className="grid gap-5">
    <Link href={"/teacher/classes/" + classId} className="text-primary hover:underline">{classroom.name}</Link>
    <h1 className="text-2xl font-semibold">Học liệu và tham gia lớp</h1>
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Khóa học gắn với lớp</h2>
      {!links.length && <p className="text-sm text-muted">Chưa gắn khóa học.</p>}
      {links.map((link) => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2">
        <span>{courses.find((course) => course.id === link.course_id)?.title ?? "Khóa không còn hiển thị"}</span>
        <TeacherForm operation="assign-course" fields={{ class: classId, remove: true }} label="Gỡ khóa">
          <input type="hidden" name="target" value={link.id} />
        </TeacherForm>
      </div>)}
      {classroom.status === "active" && available.length > 0 && <TeacherForm operation="assign-course" fields={{ class: classId }} label="Gắn khóa">
        <label className="grid gap-1">Chọn khóa học
          <select name="target" className="rounded-lg border border-border bg-card p-2">
            {available.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
      </TeacherForm>}
    </section>
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Mã mời</h2>
      {classroom.status === "active" && <TeacherForm operation="create-invite" fields={{ class: classId }} label="Tạo mã">
        <label className="grid gap-1">Số lượt tối đa<Input name="uses" type="number" min={1} max={999999} placeholder="Không giới hạn" /></label>
        <label className="grid gap-1">Hết hạn sau (giờ)<Input name="hours" type="number" min={1} max={9999} placeholder="Không hết hạn" /></label>
      </TeacherForm>}
      {codes.map((code) => <div key={code.id} className="grid gap-2 border-t border-border pt-3">
        <p><code className="font-semibold">{code.code}</code> · {code.status === "active" ? "Đang bật" : code.status === "revoked" ? "Đã thu hồi" : "Hết hạn"} · {code.used_count}{code.max_uses !== null && "/" + code.max_uses} lượt</p>
        {code.expires_at && <p className="text-sm text-muted">Hết hạn {classDate.format(new Date(code.expires_at))}</p>}
        {code.status === "active" && <TeacherForm operation="decide-invite" fields={{ class: classId, target: code.id, command: "revoke" }} label="Thu hồi mã">
          <label className="grid gap-1">Lý do<Input name="reason" maxLength={500} /></label>
        </TeacherForm>}
      </div>)}
    </section>
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Yêu cầu chờ duyệt</h2>
      {!requests.length && <p className="text-sm text-muted">Chưa có yêu cầu.</p>}
      {requests.map((item) => <div key={item.id} className="grid gap-3 border-t border-border pt-3">
        <p>Yêu cầu lúc {classDate.format(new Date(item.created_at))} · {item.match_basis === "none" ? "Chưa khớp hồ sơ" : "Khớp theo " + item.match_basis}</p>
        <p className="break-all text-sm text-muted">{item.full_name ?? "Học sinh"}{item.email ? " · " + item.email : ""}</p>
        <div className="flex flex-wrap gap-3">
          <TeacherForm operation="decide-invite" fields={{ class: classId, target: item.id, command: "approve" }} label="Duyệt">
            <label className="grid gap-1">Liên kết hồ sơ
              <select name="student" className="rounded-lg border border-border bg-card p-2">
                <option value="">Dùng hồ sơ khớp hoặc tự tạo</option>
                {students.map((student) => <option key={student.id} value={student.id}>
                  {student.full_name}{student.student_code ? " · " + student.student_code : ""}
                </option>)}
              </select>
            </label>
          </TeacherForm>
          <TeacherForm operation="decide-invite" fields={{ class: classId, target: item.id, command: "reject" }} label="Từ chối" />
        </div>
      </div>)}
    </section>
  </div>;
}
