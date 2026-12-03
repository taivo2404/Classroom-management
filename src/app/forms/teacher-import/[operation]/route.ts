import { NextResponse, type NextRequest } from "next/server";
import { str } from "@/actions/form-state";
import { rowsSchema } from "@/lib/import/students";
import { readFormPost } from "@/server/form-post";
import { getSessionContext } from "@/server/session";
import { commitImport, previewImport } from "@/server/student-import-forms";

export async function POST(request: NextRequest, { params }: { params: Promise<{ operation: string }> }) {
  const { operation } = await params;
  if (operation !== "preview" && operation !== "commit") {
    return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 404 });
  }
  const session = await getSessionContext();
  if (session?.accountType !== "teacher" || !session.workspace) {
    return NextResponse.json({ error: "Đăng nhập bằng tài khoản giáo viên để nhập học sinh." }, { status: 403 });
  }
  const form = await readFormPost(request, 8 * 1024 * 1024);
  if (form instanceof Response) return form;

  let rows: unknown;
  try {
    rows = JSON.parse(str(form, "rows"));
  } catch {
    return NextResponse.json({ error: "Tệp có dữ liệu không hợp lệ." }, { status: 400 });
  }
  const data = rowsSchema.safeParse(rows);
  if (!data.success) return NextResponse.json({ error: "Tệp có dữ liệu vượt giới hạn hoặc không hợp lệ." }, { status: 422 });
  const classId = str(form, "class");
  const result = operation === "preview"
    ? await previewImport(session.workspace.id, classId, data.data)
    : await commitImport(classId, data.data);
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
