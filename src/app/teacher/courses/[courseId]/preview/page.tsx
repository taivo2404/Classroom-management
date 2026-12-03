import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LessonContent } from "@/components/courses/lesson-content";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getCourse, getOutline } from "@/server/courses";
import { getLessonMedia } from "@/server/lesson-media";
import { requireTeacherWorkspace } from "@/server/session";

type Props = { params: Promise<{ courseId: string }>; searchParams: Promise<{ lesson?: string }> };

export default function Page(props: Props) {
  return <Suspense fallback={<p>Đang tải bản xem trước…</p>}><Preview {...props} /></Suspense>;
}

async function Preview({ params, searchParams }: Props) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const course = await getCourse(client, workspace, courseId);
  if (!course) notFound();
  const sections = (await getOutline(client, workspace, courseId))
    .map((section) => ({ ...section, lessons: section.lessons.filter((lesson) => lesson.status !== "hidden") }));
  const lessons = sections.flatMap((section) => section.lessons);
  const requested = (await searchParams).lesson;
  const selected = requested ? lessons.find((lesson) => lesson.id === requested) : lessons[0];
  if (requested && !selected) notFound();
  const assets = selected ? await getLessonMedia(client, workspace, selected.id) : [];
  const base = "/teacher/courses/" + courseId;

  return <div className="grid gap-5">
    <Link href={base} className="text-sm font-medium text-primary hover:underline">Về trình biên tập</Link>
    <header className="grid gap-2">
      <p className="text-sm text-muted">Xem trước với vai trò giáo viên</p>
      <h1 className="break-words text-3xl font-semibold">{course.title}</h1>
      {/* Ảnh HTTPS do giáo viên cấu hình được tải trực tiếp từ trình duyệt. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {course.cover_url && <img src={course.cover_url} alt={"Ảnh bìa khóa học " + course.title}
        referrerPolicy="no-referrer" className="max-h-64 w-full rounded-xl object-cover" />}
      {course.description && <p className="whitespace-pre-wrap break-words">{course.description}</p>}
      {course.objectives && <p className="whitespace-pre-wrap break-words"><strong>Mục tiêu</strong> · {course.objectives}</p>}
      {course.audience && <p className="whitespace-pre-wrap break-words"><strong>Đối tượng</strong> · {course.audience}</p>}
    </header>
    {selected ? <div className="grid items-start gap-5 md:grid-cols-[1fr_2fr]">
      <nav aria-label="Chương trình học" className="grid gap-4 rounded-xl border border-border bg-card p-4">
        {sections.filter((section) => section.lessons.length > 0).map((section) => <div key={section.id}>
          <h2 className="break-words font-semibold">{section.title}</h2>
          <ul className="mt-2 grid gap-2">
            {section.lessons.map((lesson) => <li key={lesson.id}>
              <Link href={base + "/preview?lesson=" + lesson.id} aria-current={selected.id === lesson.id ? "page" : undefined}
                className="break-words text-primary hover:underline aria-[current=page]:font-semibold">{lesson.title}</Link>
            </li>)}
          </ul>
        </div>)}
      </nav>
      <article className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-4">
        <h2 className="break-words text-xl font-semibold">{selected.title}</h2>
        <LessonContent assets={assets} />
      </article>
    </div> : <p className="text-sm text-muted">Chưa có bài học để xem trước.</p>}
  </div>;
}
