import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StudentImport } from "@/components/import/student-import";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

type Params = Promise<{ classId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải…</p>}><Importer params={params} /></Suspense>;
}
async function Importer({ params }: { params: Params }) {
  const { id } = await requireTeacherWorkspace();
  const { classId } = await params;
  if (!idSchema.safeParse(classId).success || (await getClass(await createClient(), id, classId))?.status !== "active") notFound();
  return <div className="grid gap-4">
    <Link href={"/teacher/classes/" + classId + "/students"} className="text-primary hover:underline">Danh sách học sinh</Link>
    <h1 className="text-2xl font-semibold">Nhập học sinh từ Excel</h1>
    <StudentImport classId={classId} />
  </div>;
}
