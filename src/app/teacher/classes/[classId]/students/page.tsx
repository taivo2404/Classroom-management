import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { addMemberAction, memberStatusAction } from "@/actions/classes";
import { Pagination } from "@/components/classes/pagination";
import { SaveForm } from "@/components/classes/save-form";
import { StudentForm } from "@/components/classes/student-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { memberLabels } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema, memberTransitions } from "@/lib/validation/classes";
import { findAvailableStudents } from "@/server/class-students";
import { getClass, getRoster } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

type Props = {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string; student?: string }>;
};

export default function ClassStudentsPage(props: Props) {
  return <Suspense fallback={<p>Đang tải học sinh…</p>}><Roster {...props} /></Suspense>;
}

async function Roster({ params, searchParams }: Props) {
  const workspace = await requireTeacherWorkspace();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success) notFound();
  const client = await createClient();
  const existing = await getClass(client, workspace.id, classId);
  if (!existing) notFound();
  const query = await searchParams;
  const page = /^\d{1,7}$/.test(query.page ?? "") ? Math.max(1, Number(query.page)) : 1;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 160) : "";
  const preselected = idSchema.safeParse(query.student);
  const canEnroll = existing.status === "active";
  const [{ members, active, hasNext }, candidates] = await Promise.all([
    getRoster(client, workspace.id, classId, page),
    canEnroll ? findAvailableStudents(client, workspace.id, classId, q, preselected.data) : [],
  ]);
  const base = "/teacher/classes/" + classId;
  return (
    <div className="grid gap-5">
      <Link href={base} className="break-words text-sm text-primary hover:underline">{existing.name}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Học sinh trong lớp</h1>
        {canEnroll && <Button asChild variant="outline"><Link href={base + "/import"}>Nhập Excel</Link></Button>}
      </div>
      <p className="text-sm text-muted">{active}{existing.capacity !== null ? " / " + existing.capacity : ""} đang học</p>
      {members.length === 0 && <p className="text-sm text-muted">Trang này chưa có thành viên.</p>}
      <ul className="grid gap-3">
        {members.map((member) => {
          const student = member.students;
          if (!student) return null;
          const transitions = memberTransitions[member.status].filter((status) => canEnroll || status !== "active");
          return (
            <li key={member.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div className="min-w-0">
                <Link href={base + "/students/" + student.id} className="break-words font-medium text-primary hover:underline">{student.full_name}</Link>
                <p className="text-sm text-muted">{memberLabels[member.status]}{student.student_code && " · " + student.student_code}</p>
              </div>
              {transitions.length > 0 && (
                <SaveForm action={memberStatusAction.bind(null, classId, member.id, member.status)} label="Cập nhật">
                  <select name="status" aria-label={"Trạng thái mới của " + student.full_name}
                    className="h-10 rounded-lg border border-border bg-card px-2">
                    {transitions.map((status) => <option key={status} value={status}>{memberLabels[status]}</option>)}
                  </select>
                </SaveForm>
              )}
            </li>
          );
        })}
      </ul>
      <Pagination page={page} hasNext={hasNext} query={{ q }} />
      {canEnroll && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Thêm hồ sơ vào lớp</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              <form className="flex flex-wrap items-end gap-2">
                <label className="grid flex-1 gap-1 text-sm">Tìm theo họ tên
                  <Input type="search" name="q" defaultValue={q} maxLength={160} />
                </label>
                <Button type="submit" variant="outline">Tìm</Button>
              </form>
              {preselected.success && candidates.length > 0 && (
                <p role="status" className="text-sm">Đã tạo hồ sơ. Chọn « Thêm vào lớp » để ghi danh.</p>
              )}
              {candidates.length ? (
                <SaveForm action={addMemberAction.bind(null, classId)} label="Thêm vào lớp">
                  <select name="student" aria-label="Hồ sơ học sinh" defaultValue={preselected.data ?? ""} required
                    className="h-10 min-w-0 rounded-lg border border-border bg-card px-2">
                    <option value="" disabled>Chọn học sinh</option>
                    {candidates.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.full_name}{student.student_code ? " · " + student.student_code : ""}
                      </option>
                    ))}
                  </select>
                </SaveForm>
              ) : <p className="text-sm text-muted">Không tìm thấy hồ sơ có thể thêm.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Tạo hồ sơ học sinh</CardTitle></CardHeader>
            <CardContent><StudentForm classId={classId} /></CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
