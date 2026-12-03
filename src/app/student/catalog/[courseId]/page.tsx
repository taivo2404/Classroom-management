import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createOrderAction } from "@/actions/commerce";
import { SaveForm } from "@/components/classes/save-form";
import { Button } from "@/components/ui/button";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { vnd } from "@/lib/validation/commerce";
import { catalog } from "@/server/commerce";
import { activeCourseGrants } from "@/server/learning";
import { requireStudent } from "@/server/session";

type Params = Promise<{ courseId: string }>;
const grantLabels = { purchase: "Mua gói", class: "Theo lớp", manual: "Giáo viên cấp" };
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải khóa học…</p>}><Detail params={params} /></Suspense>;
}
async function Detail({ params }: { params: Params }) {
  await requireStudent();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const [store, grants, availability, lessons] = await Promise.all([
    catalog(client, courseId), activeCourseGrants(client, courseId),
    client.rpc("catalog_offering_availability", { p_course_id: courseId }),
    client.from("lessons").select("id,title").eq("course_id", courseId).eq("status", "published").is("deleted_at", null).order("position"),
  ]);
  const course = store.courses[0];
  if (!course) notFound();
  if (lessons.error || grants.error || availability.error) throw new Error("Không tải được thông tin đăng ký khóa học.");
  const options = new Map(availability.data.map((offer) => [offer.offering_id, offer]));
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/student/catalog" className="text-primary hover:underline">Danh mục khóa học</Link>
    <h1 className="text-2xl font-semibold">{course.title}</h1>
    {course.description && <p className="whitespace-pre-wrap break-words">{course.description}</p>}
    {grants.data.length > 0 && <section className="grid gap-2">
      <h2 className="text-lg font-semibold">Quyền học hiện có</h2>
      <ul className="list-inside list-disc text-sm">
        {grants.data.map((grant) => <li key={grant.id}>{grantLabels[grant.source]} · {grant.expires_at
          ? "Đến " + classDate.format(new Date(grant.expires_at)) : "Không hết hạn"}</li>)}
      </ul>
      <Link href={"/student/courses/" + courseId} className="text-primary hover:underline">Bạn đã có quyền · Vào học</Link>
    </section>}
    <h2 className="text-lg font-semibold">Chương trình</h2>
    <ul className="list-inside list-disc">{lessons.data.map((lesson) => <li key={lesson.id}>{lesson.title}</li>)}</ul>
    <h2 className="text-lg font-semibold">Gói đăng ký</h2>
    {store.offerings.map((offer) => {
      const info = options.get(offer.id);
      if (!info) return null;
      return <section key={offer.id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">{offer.title} · {vnd(offer.price_vnd)}</h3>
        <p className="text-sm text-muted">{info.class_name ? "Theo lớp " + info.class_name : "Tự học"} · {offer.access_days ? offer.access_days + " ngày" : "Không hết hạn"}</p>
        {info.class_full ? <>
          <p className="text-sm">Lớp đã đủ chỗ.</p>
          <Button type="button" disabled className="justify-self-start">Đăng ký gói</Button>
        </> : <SaveForm action={createOrderAction.bind(null, offer.id)} label="Đăng ký gói" />}
      </section>;
    })}
  </main>;
}
