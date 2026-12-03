import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteCourseContentAction, retireMediaAction, updateDurationAction, uploadMediaAction } from "@/actions/courses";
import { SaveForm } from "@/components/classes/save-form";
import { OutlineForm } from "@/components/courses/outline-form";
import { PublicationForm } from "@/components/courses/publication-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getCourse, getLesson, lessonProgressCount } from "@/server/courses";
import { getLessonMedia } from "@/server/lesson-media";
import { requireTeacherWorkspace } from "@/server/session";

type Props = {
  params: Promise<{ courseId: string; lessonId: string }>;
  searchParams: Promise<{ upload?: string }>;
};

const statusLabels = { uploading: "Đang tải", processing: "Đang xử lý", ready: "Sẵn sàng", failed: "Tải thất bại" };
const kindLabels = { video: "Video", pdf: "PDF", file: "Tệp" };

export default function Page(props: Props) {
  return <Suspense fallback={<p>Đang tải bài học…</p>}><LessonEditor {...props} /></Suspense>;
}

async function LessonEditor({ params, searchParams }: Props) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { courseId, lessonId } = await params;
  if (!idSchema.safeParse(courseId).success || !idSchema.safeParse(lessonId).success) notFound();
  const client = await createClient();
  const [course, lesson] = await Promise.all([
    getCourse(client, workspace, courseId), getLesson(client, workspace, courseId, lessonId),
  ]);
  if (!course || !lesson) notFound();
  const [assets, affected] = await Promise.all([
    getLessonMedia(client, workspace, lessonId), lessonProgressCount(client, workspace, lessonId),
  ]);
  const failed = (await searchParams).upload === "failed";
  const canPublish = assets.length > 0 && assets.every((asset) => asset.status === "ready");
  const base = "/teacher/courses/" + courseId;

  return <div className="grid gap-5">
    <Link href={base} className="break-words text-sm text-primary hover:underline">{course.title}</Link>
    <h1 className="break-words text-2xl font-semibold">{lesson.title}</h1>
    <PublicationForm course={courseId} lesson={lessonId} status={lesson.status} blocked={!canPublish} />
    {lesson.status !== "hidden" && <Link href={base + "/preview?lesson=" + lessonId} className="text-primary hover:underline">Xem trước bài học</Link>}
    <Card><CardHeader><CardTitle>Thông tin bài học</CardTitle></CardHeader><CardContent>
      <OutlineForm course={courseId} target={{ kind: "lesson", id: lessonId }} existing={lesson} label="Lưu bài học" />
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Học liệu</CardTitle></CardHeader><CardContent className="grid gap-4">
      {failed && <p role="alert" className="text-sm">Tải lên thất bại. Hãy bỏ qua tệp lỗi và tải lại.</p>}
      {assets.length === 0 && <p className="text-sm text-muted">Chưa có học liệu.</p>}
      <ul className="grid gap-2">
        {assets.map((asset, index) => <li key={asset.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
          <span>{kindLabels[asset.kind]} {index + 1} · {statusLabels[asset.status]}{asset.duration_sec ? " · " + asset.duration_sec + " giây" : ""}</span>
          {asset.status === "ready" && asset.kind === "video" && asset.duration_sec === null &&
            <SaveForm action={updateDurationAction.bind(null, courseId, lessonId, asset.id)} label="Lưu thời lượng">
              <label className="grid gap-1">Thời lượng video cũ (giây)<Input name="duration" type="number" min={1} max={999999} required /></label>
            </SaveForm>}
          {asset.status !== "ready" && <SaveForm action={retireMediaAction.bind(null, courseId, lessonId, asset.id)} label="Bỏ qua tệp" />}
        </li>)}
      </ul>
      {lesson.status !== "published" ? <SaveForm action={uploadMediaAction.bind(null, courseId, lessonId)} label="Tải học liệu">
        <Field id="lesson-file" label="Video hoặc PDF" hint="MP4, WebM hoặc PDF, tối đa 50 MB.">
          <Input id="lesson-file" name="file" type="file" accept="video/mp4,video/webm,application/pdf" required />
        </Field>
        <Field id="lesson-duration" label="Thời lượng video (giây)" hint="Bắt buộc với video. Bỏ trống khi tải PDF.">
          <Input id="lesson-duration" name="duration" type="number" min={1} max={999999} step={1} />
        </Field>
      </SaveForm> : <p className="text-sm text-muted">Ẩn bài học để thêm học liệu.</p>}
    </CardContent></Card>
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-medium">Xóa bài học</summary>
      <div className="grid gap-3 pt-3">
        <p>{affected} học sinh có tiến độ ở bài này. {affected > 0 && "Nên dùng nút Ẩn để có thể mở lại bài."}</p>
        <SaveForm action={deleteCourseContentAction.bind(null, courseId, lessonId)} label="Xóa bài học">
          <label className="flex gap-2"><input type="checkbox" name="confirmed" required />Tôi xác nhận xóa bài khỏi chương trình học.</label>
        </SaveForm>
      </div>
    </details>
  </div>;
}
