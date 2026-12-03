import { memberLabels } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { classReport } from "@/server/reports";
import { getSessionContext } from "@/server/session";

const csvCell = (input: string | number) => {
  const value = String(input);
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export async function POST(request: Request, { params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const session = await getSessionContext();
  if (session?.accountType !== "teacher" || !session.workspace || !idSchema.safeParse(classId).success) return new Response(null, { status: 404 });
  const client = await createClient();
  if (!await getClass(client, session.workspace.id, classId)) return new Response(null, { status: 404 });
  const rows = await classReport(client, classId);
  const audit = await client.rpc("log_student_export", { p_workspace_id: session.workspace.id, p_row_count: rows.length });
  if (audit.error) return new Response("Không ghi được nhật ký xuất dữ liệu.", { status: 503 });
  const sheet = [["Học sinh", "Trạng thái", "Có mặt", "Đã điểm danh", "Bài hoàn thành", "Bài đã xuất bản"],
    ...rows.map((row) => [row.full_name, memberLabels[row.member_status], row.attended, row.marked, row.completed, row.lessons])];
  return new Response("\uFEFF" + sheet.map((row) => row.map(csvCell).join(",")).join("\r\n"), { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="classhub-class-report.csv"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
