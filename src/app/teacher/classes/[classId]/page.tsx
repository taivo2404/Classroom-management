import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { classStatusAction, deleteClassAction } from "@/actions/classes";
import { ClassForm } from "@/components/classes/class-form";
import { SaveForm } from "@/components/classes/save-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { classDate, memberLabels } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { countPendingClassRequests, getClass, getClassActivity, getRoster } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string }>;

export default function ClassPage({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải thông tin lớp…</p>}><ClassOverview params={params} /></Suspense>;
}

async function ClassOverview({ params }: { params: Params }) {
  const workspace = await requireTeacherWorkspace();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success) notFound();
  const client = await createClient();
  const existing = await getClass(client, workspace.id, classId);
  if (!existing) notFound();
  const [roster, { schedule, activity }, pending] = await Promise.all([
    getRoster(client, workspace.id, classId, 1),
    getClassActivity(client, workspace.id, classId),
    countPendingClassRequests(client, workspace.id, classId),
  ]);
  return (
    <div className="grid gap-5">
      <Link href="/teacher/classes" className="text-sm text-primary hover:underline">Danh sách lớp</Link>
      <header className="grid gap-2">
        <h1 className="break-words text-2xl font-semibold">{existing.name}</h1>
        <p className="text-sm text-muted">
          {existing.status === "active" ? "Hoạt động" : "Đã lưu trữ"} · {roster.active}
          {existing.capacity !== null ? " / " + existing.capacity : ""} học sinh đang học
        </p>
        {existing.description && <p className="whitespace-pre-wrap break-words">{existing.description}</p>}
      </header>
      <div className="flex flex-wrap gap-2">
      <Button asChild><Link href={"/teacher/classes/" + classId + "/students"}>Quản lý học sinh</Link></Button>
      <Button asChild variant="outline"><Link href={"/teacher/classes/" + classId + "/access"}>Học liệu và mã mời</Link></Button>
      <Button asChild variant="outline"><Link href={"/teacher/classes/" + classId + "/schedule"}>Lịch học và điểm danh</Link></Button>
      <Button asChild variant="outline"><Link href={"/teacher/classes/" + classId + "/report"}>Báo cáo lớp</Link></Button>
      </div>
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
      <SaveForm action={classStatusAction.bind(null, classId)} label={existing.status === "active" ? "Lưu trữ lớp" : "Khôi phục lớp"}>
        <input type="hidden" name="status" value={existing.status === "active" ? "archived" : "active"} />
        {existing.status === "active" && <p className="text-sm text-muted">Lưu trữ sẽ chặn ghi danh mới và đóng các gói bán gắn với lớp.</p>}
      </SaveForm>
      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-medium">Xóa lớp</summary>
        <div className="grid gap-3 pt-3">
          <p>Lớp sẽ ẩn khỏi danh sách. Mã mời và gói theo lớp ngừng hoạt động. Dữ liệu điểm danh và quyền khóa học đã cấp vẫn được lưu.</p>
          <SaveForm action={deleteClassAction.bind(null, classId)} label="Xóa lớp">
            <label className="flex gap-2"><input type="checkbox" name="confirmed" required />Tôi xác nhận xóa lớp khỏi danh sách.</label>
          </SaveForm>
        </div>
      </details>
    </div>
  );
}
