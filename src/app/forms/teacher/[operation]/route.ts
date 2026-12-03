import { NextResponse, type NextRequest } from "next/server";
import { idSchema } from "@/lib/validation/classes";
import { handleFormPost, isSameOriginForm } from "@/server/form-post";
import { getSessionContext, homePath } from "@/server/session";
import { teacherForms, type TeacherFormOperation } from "@/server/teacher-forms";

export async function POST(request: NextRequest, { params }: { params: Promise<{ operation: string }> }) {
  const { operation } = await params;
  if (!Object.hasOwn(teacherForms, operation)) {
    return NextResponse.json({ message: "Thao tác không hợp lệ." }, { status: 404 });
  }
  const fields = request.nextUrl.searchParams;
  const apply = teacherForms[operation as TeacherFormOperation];
  const destinations = [
    ["class", "/teacher/classes"],
    ["course", "/teacher/courses"],
    ["order", "/teacher/orders"],
  ];
  let back = "/teacher";
  for (const [key, path] of destinations) {
    const id = idSchema.safeParse(fields.get(key));
    if (!id.success) continue;
    back = path + "/" + id.data;
    break;
  }
  const upload = operation === "upload-media";
  if (upload && !isSameOriginForm(request)) {
    return NextResponse.json({ message: "Yêu cầu không hợp lệ. Hãy tải lại trang rồi thử lại." }, { status: 403 });
  }
  const uploadSession = upload ? await getSessionContext() : undefined;
  if (upload && (uploadSession?.accountType !== "teacher" || !uploadSession.workspace)) {
    return NextResponse.json({ message: "Đăng nhập bằng tài khoản giáo viên để tải học liệu." }, { status: 403 });
  }
  return handleFormPost(request, async (form) => {
    const session = uploadSession ?? await getSessionContext();
    if (!session) return { redirectTo: "/login?next=" + encodeURIComponent(back) };
    if (!session.workspace || session.accountType !== "teacher") return { redirectTo: homePath(session) };
    return apply(session.workspace.id, fields, form);
  }, () => back, upload ? 51 * 1024 * 1024 : 131_072, upload);
}
