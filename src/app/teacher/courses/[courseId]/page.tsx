import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteCourseContentAction } from "@/actions/courses";
import { SaveForm } from "@/components/classes/save-form";
import { CourseForm } from "@/components/courses/course-form";
import { OutlineForm } from "@/components/courses/outline-form";
import { PublicationForm } from "@/components/courses/publication-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { publicationLabels } from "@/lib/validation/courses";
import { getCourse, getOutline } from "@/server/courses";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ courseId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải trình biên tập…</p>}><Editor params={params} /></Suspense>;
}

async function Editor({ params }: { params: Params }) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const course = await getCourse(client, workspace, courseId);
  if (!course) notFound();
  const sections = await getOutline(client, workspace, courseId);
  const base = "/teacher/courses/" + courseId;
  return <div className="grid gap-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="min-w-0 break-words text-2xl font-semibold">{course.title}</h1>
      <Button asChild variant="outline"><Link href={base + "/preview"}>Xem trước khóa học</Link></Button>
    </header>
    <nav className="flex flex-wrap gap-4 text-primary">
      <Link className="hover:underline" href={base + "/access"}>Lớp và học viên</Link>
      <Link className="hover:underline" href={base + "/sales"}>Gói mở bán</Link>
    </nav>
    <PublicationForm course={courseId} status={course.status} />
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-semibold">Thông tin khóa học</summary>
      <div className="pt-4"><CourseForm existing={course} /></div>
    </details>
    <h2 className="text-xl font-semibold">Chương trình học</h2>
    {sections.map((section) => <Card key={section.id}>
      <CardHeader><CardTitle>{section.title}</CardTitle></CardHeader>
      <CardContent className="grid gap-4">
        <ol className="grid gap-2">
          {section.lessons.map((lesson) => <li key={lesson.id} className="flex flex-wrap gap-x-2">
            <Link className="break-words text-primary hover:underline" href={base + "/lessons/" + lesson.id}>{lesson.title}</Link>
            <span className="text-sm text-muted">{publicationLabels[lesson.status]}</span>
          </li>)}
        </ol>
        <details><summary className="cursor-pointer font-medium">Sửa chương</summary>
          <div className="pt-3"><OutlineForm course={courseId} target={{ kind: "section", id: section.id }} existing={section} label="Lưu chương" /></div>
        </details>
        <details><summary className="cursor-pointer font-medium">Thêm bài học</summary>
          <div className="pt-3"><OutlineForm course={courseId} target={{ kind: "lesson", id: null, section: section.id }}
            position={Math.min((section.lessons.at(-1)?.position ?? -1) + 1, 9999999)} label="Tạo bài học" /></div>
        </details>
      </CardContent>
    </Card>)}
    <Card><CardHeader><CardTitle>Thêm chương</CardTitle></CardHeader><CardContent>
      <OutlineForm course={courseId} target={{ kind: "section", id: null }} position={Math.min((sections.at(-1)?.position ?? -1) + 1, 9999999)} label="Tạo chương" />
    </CardContent></Card>
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-medium">Xóa khóa học</summary>
      <div className="pt-3">
        <SaveForm action={deleteCourseContentAction.bind(null, courseId, null)} label="Xóa khóa học">
          <label className="flex gap-2"><input type="checkbox" name="confirmed" required />Tôi xác nhận xóa khóa chưa từng có đơn hoặc quyền học.</label>
        </SaveForm>
      </div>
    </details>
  </div>;
}
