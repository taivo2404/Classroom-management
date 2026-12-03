import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/classes/pagination";
import { AuditList } from "@/components/reports/audit-list";
import { createClient } from "@/lib/supabase/server";
import { auditLogs } from "@/server/reports";
import { requireTeacherWorkspace } from "@/server/session";

type Query = Promise<{ page?: string }>;
export default function Page({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<p>Đang tải nhật ký…</p>}><Audit searchParams={searchParams} /></Suspense>;
}
async function Audit({ searchParams }: { searchParams: Query }) {
  const { id } = await requireTeacherWorkspace();
  const { page: raw } = await searchParams;
  const page = typeof raw === "string" && /^\d{1,7}$/.test(raw) ? Math.max(1, Number(raw)) : 1;
  const result = await auditLogs(await createClient(), id, page);
  return <main className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/teacher" className="text-primary hover:underline">Trang giáo viên</Link>
    <h1 className="text-2xl font-semibold">Nhật ký thao tác</h1>
    <p className="text-sm text-muted">Mã workspace · <code>{id}</code></p>
    <AuditList rows={result.rows} />
    <Pagination page={page} hasNext={result.hasNext} />
  </main>;
}
