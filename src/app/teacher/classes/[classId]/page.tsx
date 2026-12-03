import Link from "next/link";
import { Suspense } from "react";
import { ClassForm } from "@/components/classes/class-form";
import { TeacherForm } from "@/components/classes/teacher-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { classDate, memberLabels } from "@/lib/class-display";
import { countPendingClassRequests, getClassActivity, getRoster } from "@/server/classes";
import { getClassContext } from "./class-context";

type Params = Promise<{ classId: string }>;

export default function ClassPage({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải thông tin lớp…</p>}><ClassOverview params={params} /></Suspense>;
}

async function ClassOverview({ params }: { params: Params }) {
  const { classId } = await params;
  const { client, classroom: existing, workspace } = await getClassContext(classId);
  const [roster, { schedule, activity }, pending] = await Promise.all([
    getRoster(client, workspace, classId, 1),
    getClassActivity(client, workspace, classId),
    countPendingClassRequests(client, workspace, classId),
  ]);
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="break-words text-2xl font-semibold">{existing.name}</h1>
        <p className="text-sm text-muted">
          {existing.status === "active" ? "Hoạt động" : "Đã lưu trữ"} · {roster.active}
          {existing.capacity !== null ? " / " + existing.capacity : ""} học sinh đang học
        </p>
        {existing.description && <p className="whitespace-pre-wrap break-words">{existing.description}</p>}
      </header>
      <Card>
        <CardHeader><CardTitle>Việc cần làm</CardTitle></CardHeader>
        <CardContent>
          {pending > 0 ? <Link className="text-primary hover:underline" href={"/teacher/classes/" + classId + "/access"}>
            {pending} yêu cầu tham gia chờ duyệt
          </Link> : <p className="text-sm text-muted">Không có yêu cầu tham gia chờ duyệt.</p>}
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Lịch sắp tới</CardTitle></CardHeader>
          <CardContent>
            {schedule.length ? <ul className="grid gap-2">
              {schedule.map((session) => <li key={session.id}>{session.title} · {classDate.format(new Date(session.starts_at))}</li>)}
            </ul> : <p className="text-sm text-muted">Chưa có buổi học sắp tới.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Thành viên cập nhật gần đây</CardTitle></CardHeader>
          <CardContent>
            {activity.length ? <ul className="grid gap-2">
              {activity.map((item) => <li key={item.id}>
                {item.students?.full_name} · {memberLabels[item.status]}
                <p className="text-sm text-muted">{classDate.format(new Date(item.updated_at))}</p>
              </li>)}
            </ul> : <p className="text-sm text-muted">Chưa có thay đổi thành viên.</p>}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Thông tin lớp</CardTitle></CardHeader>
        <CardContent><ClassForm existing={existing} /></CardContent>
      </Card>
      <TeacherForm operation="class-status" fields={{ class: classId }} label={existing.status === "active" ? "Lưu trữ lớp" : "Khôi phục lớp"}>
        <input type="hidden" name="status" value={existing.status === "active" ? "archived" : "active"} />
        {existing.status === "active" && <p className="text-sm text-muted">Lưu trữ sẽ chặn ghi danh mới và đóng các gói bán gắn với lớp.</p>}
      </TeacherForm>
      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-medium">Xóa lớp</summary>
        <div className="grid gap-3 pt-3">
          <p>Lớp sẽ ẩn khỏi danh sách. Mã mời và gói theo lớp ngừng hoạt động. Dữ liệu điểm danh và quyền khóa học đã cấp vẫn được lưu.</p>
          <TeacherForm operation="delete-class" fields={{ class: classId }} label="Xóa lớp">
            <label className="flex gap-2"><input type="checkbox" name="confirmed" required />Tôi xác nhận xóa lớp khỏi danh sách.</label>
          </TeacherForm>
        </div>
      </details>
    </div>
  );
}
