import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StudentImport } from "@/components/import/student-import";
import { getClassContext } from "../class-context";

type Params = Promise<{ classId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải…</p>}><Importer params={params} /></Suspense>;
}
async function Importer({ params }: { params: Params }) {
  const { classId } = await params;
  const { classroom } = await getClassContext(classId);
  if (classroom.status !== "active") notFound();
  return <div className="grid gap-4">
    <p className="text-sm text-muted">{classroom.name}</p>
    <h1 className="text-2xl font-semibold">Nhập học sinh từ Excel</h1>
    <StudentImport classId={classId} />
  </div>;
}
