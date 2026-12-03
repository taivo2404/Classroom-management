import { notFound } from "next/navigation";
import { Suspense } from "react";
import { openSupportAction } from "@/actions/reports";
import { SaveForm } from "@/components/classes/save-form";
import { AuditList } from "@/components/reports/audit-list";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { requireSession } from "@/server/session";

type Query = Promise<{ session?: string }>;
export default function Page({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<p>Đang tải cổng hỗ trợ…</p>}><Support searchParams={searchParams} /></Suspense>;
}
async function Support({ searchParams }: { searchParams: Query }) {
  if ((await requireSession()).platformRole !== "admin") notFound();
  const id = idSchema.safeParse((await searchParams).session);
  const data = id.success ? (await (await createClient()).rpc("read_support_audit", { p_session_id: id.data })).data : null;
  return <main className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-5 px-4 py-8">
    <h1 className="text-2xl font-semibold">Cổng hỗ trợ</h1>
    <SaveForm action={openSupportAction} label="Mở phiên hỗ trợ">
      <label className="grid gap-1">Mã workspace<Input name="workspace" required /></label>
      <label className="grid gap-1">Lý do hỗ trợ<Input name="reason" maxLength={500} required /></label>
    </SaveForm>
    {id.success && (data?.length ? <AuditList rows={data} /> : <p>Phiên đã hết hạn hoặc không khả dụng.</p>)}
  </main>;
}
