import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TrackedVideo } from "@/components/learning/tracked-video";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { lastVideoSegment, studentCourse } from "@/server/learning";
import { requireStudent } from "@/server/session";

type Props = { params: Promise<{ courseId: string }>; searchParams: Promise<{ lesson?: string }> };
export default function Page(props: Props) {
  return <Suspense fallback={<p className="p-8">Đang tải bài học…</p>}><Learning {...props} /></Suspense>;
}
async function Learning({ params, searchParams }: Props) {
  await requireStudent();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const data = await studentCourse(client, courseId);
  if (!data) notFound();
  const requested = (await searchParams).lesson;
  const selected = requested ? data.lessons.find((item) => item.id === requested)
    : data.lessons.find((item) => item.id === data.progress[0]?.lesson_id) ?? data.lessons[0];
  if (requested && !selected) notFound();
  const result = selected ? await client.rpc("get_lesson_assets", { p_lesson_id: selected.id }) : null;
  if (result?.error) throw new Error("Không tải được học liệu.");
  const assets = result?.data ?? [];
  const lastSegment = selected && data.progress.some((item) => item.lesson_id === selected.id)
    ? await lastVideoSegment(client, selected.id, assets.filter((asset) => asset.kind === "video").map((asset) => asset.id))
    : null;
  return <main className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-5 px-4 py-8">
    <Link href="/student" className="text-primary hover:underline">Khóa học của tôi</Link>
    <h1 className="break-words text-2xl font-semibold">{data.course.title}</h1>
    <p className="text-sm text-muted">{data.progress.filter((item) => item.status === "completed").length}/{data.lessons.length} bài đã hoàn thành</p>
    <div className="grid items-start gap-5 md:grid-cols-[1fr_2fr]">
      <nav aria-label="Chương trình" className="grid gap-4 rounded-xl border border-border bg-card p-4">
        {data.sections.map((section) => <div key={section.id}>
          <h2 className="font-semibold">{section.title}</h2>
          {data.lessons.filter((lesson) => lesson.section_id === section.id).map((lesson) => <Link key={lesson.id}
            aria-current={lesson.id === selected?.id ? "page" : undefined}
            className="block break-words py-1 text-primary hover:underline aria-[current=page]:font-semibold"
            href={"/student/courses/" + courseId + "?lesson=" + lesson.id}>
            {lesson.title}{data.progress.some((item) => item.lesson_id === lesson.id && item.status === "completed") ? " ✓" : ""}
          </Link>)}
        </div>)}
      </nav>
      <article className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-4">
        <h2 className="text-xl font-semibold">{selected?.title ?? "Chưa có bài xuất bản"}</h2>
        {selected && !assets.length && <p className="text-sm text-muted">Chưa có học liệu khả dụng.</p>}
        {selected && assets.map((asset, index) => asset.kind === "video"
          ? <TrackedVideo key={asset.id} lesson={selected.id} asset={asset.id} duration={asset.duration_sec}
              resumeAt={lastSegment?.asset_id === asset.id ? lastSegment.end_sec : 0} />
          : <a className="text-primary hover:underline" key={asset.id} target="_blank" rel="noreferrer"
              href={"/student/media/" + selected.id + "/" + asset.id}>Mở tài liệu {index + 1}</a>)}
      </article>
    </div>
  </main>;
}
