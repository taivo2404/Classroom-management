import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createOrderAction } from "@/actions/commerce";
import { SaveForm } from "@/components/classes/save-form";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { vnd } from "@/lib/validation/commerce";
import { catalog } from "@/server/commerce";
import { studentCourse } from "@/server/learning";
import { requireStudent } from "@/server/session";

type Params = Promise<{ courseId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải khóa học…</p>}><Detail params={params} /></Suspense>;
}
async function Detail({ params }: { params: Params }) {
  await requireStudent();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const [store, access, lessons] = await Promise.all([
    catalog(client, courseId), studentCourse(client, courseId),
    client.from("lessons").select("id,title").eq("course_id", courseId).eq("status", "published").is("deleted_at", null).order("position"),
  ]);
  const course = store.courses[0];
  if (!course) notFound();
  if (lessons.error) throw new Error("Không tải được chương trình.");
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/student/catalog" className="text-primary hover:underline">Danh mục khóa học</Link>
    <h1 className="text-2xl font-semibold">{course.title}</h1>
    {course.description && <p className="whitespace-pre-wrap break-words">{course.description}</p>}
    {access && <Link href={"/student/courses/" + courseId} className="text-primary hover:underline">Bạn đã có quyền · Vào học</Link>}
    <h2 className="text-lg font-semibold">Chương trình</h2>
    <ul className="list-inside list-disc">{lessons.data.map((lesson) => <li key={lesson.id}>{lesson.title}</li>)}</ul>
    <h2 className="text-lg font-semibold">Gói đăng ký</h2>
    {store.offerings.map((offer) => <section key={offer.id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
      <h3 className="font-semibold">{offer.title} · {vnd(offer.price_vnd)}</h3>
      <p className="text-sm text-muted">{offer.kind === "class_bound" ? "Theo lớp" : "Tự học"} · {offer.access_days ? offer.access_days + " ngày" : "Không hết hạn"}</p>
      <SaveForm action={createOrderAction.bind(null, offer.id)} label="Đăng ký gói" />
    </section>)}
  </main>;
}
