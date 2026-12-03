import Link from "next/link";
import { Suspense } from "react";
import { memberLabels } from "@/lib/class-display";
import { classReport } from "@/server/reports";
import { getClassContext } from "../class-context";

type Params = Promise<{ classId: string }>;
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p>Đang tải báo cáo…</p>}><Report params={params} /></Suspense>;
}
async function Report({ params }: { params: Params }) {
  const { classId } = await params;
  const { client, classroom } = await getClassContext(classId);
  const rows = await classReport(client, classId);
  const attended = rows.reduce((sum, row) => sum + row.attended, 0);
  const marked = rows.reduce((sum, row) => sum + row.marked, 0);
  const rate = marked ? Math.round(100 * attended / marked) + "%" : "Chưa có";
  return <div className="grid gap-4">
    <Link href={"/teacher/classes/" + classId} className="text-primary hover:underline">{classroom.name}</Link>
    <h1 className="text-2xl font-semibold">Báo cáo lớp</h1>
    <p>Chuyên cần · {rate} ({attended}/{marked} lượt đã điểm danh)</p>
    <form action={"/teacher/classes/" + classId + "/report/export"} method="post">
      <button className="rounded-lg border border-border bg-card px-3 py-2 font-medium text-primary" type="submit">Xuất báo cáo CSV</button>
    </form>
    {!rows.length && <p className="text-muted">Chưa có học sinh trong lớp.</p>}
    {rows.length > 0 && <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <thead><tr>{["Học sinh", "Trạng thái", "Có mặt / đã điểm danh", "Bài hoàn thành / đã xuất bản"].map((label) =>
          <th className="border-b border-border p-2" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((item) => <tr key={item.student_id}>
          {[item.full_name, memberLabels[item.member_status], item.attended + "/" + item.marked, item.completed + "/" + item.lessons]
            .map((value, index) => <td key={index} className="border-b border-border p-2">{value}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}
