import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { classDate, memberLabels } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getStudentActivity, getStudentInClass } from "@/server/class-students";
import { getClass } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string; studentId: string }>;
const sources = { teacher: "Giáo viên thêm", excel: "Nhập Excel", code: "Mã lớp", purchase: "Mua gói" };
const attendanceLabels = { present: "Có mặt", absent: "Vắng", late: "Đi muộn", excused: "Vắng có phép" };

export default function StudentPage({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải hồ sơ…</p>}><StudentDetail params={params} /></Suspense>;
}

async function StudentDetail({ params }: { params: Params }) {
  const workspace = await requireTeacherWorkspace();
  const { classId, studentId } = await params;
  if (!idSchema.safeParse(classId).success || !idSchema.safeParse(studentId).success) notFound();
  const client = await createClient();
  const [classroom, membership] = await Promise.all([
    getClass(client, workspace.id, classId),
    getStudentInClass(client, workspace.id, classId, studentId),
  ]);
  if (!classroom || !membership?.students) notFound();
  const student = membership.students;
  const { attendance, started, completed } = await getStudentActivity(client, workspace.id, classId, studentId);
  const details = [
    ["Mã học sinh", student.student_code ?? "Chưa có"],
    ["Email", student.email ?? "Chưa có"],
    ["Số điện thoại", student.phone ?? "Chưa có"],
    ["Hồ sơ", student.status === "active" ? "Hoạt động" : "Đã lưu trữ"],
    ["Tài khoản", student.user_id ? "Đã liên kết" : "Chưa liên kết"],
  ];
  const history = [
    ["Trạng thái", memberLabels[membership.status]],
    ["Nguồn ghi danh", sources[membership.source]],
    ["Tham gia gần nhất", classDate.format(new Date(membership.joined_at))],
    ...(membership.removed_at ? [["Rời lớp", classDate.format(new Date(membership.removed_at))]] : []),
  ];
  return (
    <div className="grid gap-5">
      <Link href={"/teacher/classes/" + classId + "/students"} className="break-words text-sm text-primary hover:underline">
        {classroom.name} · Danh sách học sinh
      </Link>
      <h1 className="break-words text-2xl font-semibold">{student.full_name}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {[{ title: "Hồ sơ học sinh", rows: details }, { title: "Tham gia lớp", rows: history }].map(({ title, rows }) => (
          <Card key={title}>
            <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-2">
                {rows.map(([label, value]) => (
                  <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="break-words">{value}</dd></div>
                ))}
              </dl>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Chuyên cần trong lớp</CardTitle></CardHeader>
          <CardContent>
            {attendance.length ? <ul className="grid gap-2">
              {attendance.map((record) => <li key={record.id}>
                {record.class_sessions.title} · {attendanceLabels[record.status]}
                <p className="text-sm text-muted">{classDate.format(new Date(record.class_sessions.starts_at))}</p>
              </li>)}
            </ul> : <p className="text-sm text-muted">Chưa có dữ liệu điểm danh.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Tiến độ học trong workspace</CardTitle></CardHeader>
          <CardContent>
            {started ? <p>{completed} / {started} bài đã bắt đầu được hoàn thành.</p>
              : <p className="text-sm text-muted">Chưa có bài học đã bắt đầu.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
