import type { NextRequest } from "next/server";
import { safeNextPath } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";

/**
 * Điểm đến của liên kết xác nhận email (PKCE): đổi `code` lấy phiên rồi chuyển vào trang chủ
 * để trang chủ điều hướng theo vai trò. `next` chỉ nhận đường dẫn nội bộ (chống open redirect).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  // Dùng đường dẫn tương đối để trình duyệt giữ host chuyển tiếp của Codespaces.
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return new Response(null, { status: 307, headers: { Location: next } });
  }
  return new Response(null, { status: 307, headers: { Location: "/login?error=callback" } });
}
