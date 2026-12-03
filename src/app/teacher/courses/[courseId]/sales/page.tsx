import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { saveBankAction, saveOfferingAction } from "@/actions/commerce";
import { SaveForm } from "@/components/classes/save-form";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { vnd } from "@/lib/validation/commerce";
import { sellerData } from "@/server/commerce";
import { getCourse } from "@/server/courses";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ courseId: string }>;
type Seller = Awaited<ReturnType<typeof sellerData>>;

export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải gói học…</p>}><Sales params={params} /></Suspense>;
}

async function Sales({ params }: { params: Params }) {
  const { id: workspace } = await requireTeacherWorkspace();
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const client = await createClient();
  const course = await getCourse(client, workspace, courseId);
  if (!course) notFound();
  const { offerings, classes, bank } = await sellerData(client, workspace, courseId);
  return <div className="grid gap-5">
    <Link href={"/teacher/courses/" + courseId} className="text-primary hover:underline">{course.title}</Link>
    <h1 className="text-2xl font-semibold">Gói mở bán</h1>
    <Link href="/teacher/orders" className="text-primary hover:underline">Đơn và thanh toán</Link>
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Tài khoản nhận tiền của workspace</h2>
      <SaveForm action={saveBankAction.bind(null, courseId)} label="Lưu thông tin chuyển khoản">
        <label className="grid gap-1">Ngân hàng<Input name="bank_name" defaultValue={bank?.bank_name} required maxLength={120} /></label>
        <label className="grid gap-1">Tên chủ tài khoản<Input name="account_name" defaultValue={bank?.account_name} required maxLength={120} /></label>
        <label className="grid gap-1">Số tài khoản<Input name="account_number" inputMode="numeric" defaultValue={bank?.account_number} required maxLength={30} /></label>
      </SaveForm>
    </section>
    {offerings.map((offer) => <details key={offer.id} className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-medium">{offer.title} · {vnd(offer.price_vnd)} · {offer.status === "on_sale" ? "Mở bán" : offer.status === "closed" ? "Đã đóng" : "Bản nháp"}</summary>
      <div className="pt-4"><OfferingForm course={courseId} classes={classes} offer={offer} /></div>
    </details>)}
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Tạo gói</h2>
      <OfferingForm course={courseId} classes={classes} />
    </section>
  </div>;
}

function OfferingForm({ course, classes, offer }: { course: string; classes: Seller["classes"]; offer?: Seller["offerings"][number] }) {
  return <SaveForm action={saveOfferingAction.bind(null, course, offer?.id ?? null)} label={offer ? "Lưu gói" : "Tạo gói"}>
    <label className="grid gap-1">Tên gói<Input name="title" defaultValue={offer?.title} maxLength={160} required /></label>
    <label className="grid gap-1">Giá (đồng)<Input name="price_vnd" type="number" min={1} step={1} defaultValue={offer?.price_vnd} required /></label>
    <label className="grid gap-1">Số ngày truy cập<Input name="access_days" type="number" min={1} max={9999} defaultValue={offer?.access_days ?? ""} placeholder="Không hết hạn" /></label>
    {offer ? <p>{offer.kind === "self_paced" ? "Tự học" : classes.find((item) => item.id === offer.class_id)?.name ?? "Theo lớp"}</p>
      : <label className="grid gap-1">Loại gói<select name="class_id" className="rounded-lg border border-border bg-card p-2">
        <option value="">Tự học</option>
        {classes.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
    <label className="grid gap-1">Trạng thái<select name="status" defaultValue={offer?.status ?? "draft"} className="rounded-lg border border-border bg-card p-2">
      <option value="draft">Bản nháp</option><option value="on_sale">Mở bán</option><option value="closed">Đóng</option>
    </select></label>
  </SaveForm>;
}
