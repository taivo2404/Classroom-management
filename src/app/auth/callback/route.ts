import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";

/**
 * Điểm đến của liên kết xác nhận email (PKCE): đổi `code` lấy phiên rồi chuyển vào trang chủ
 * để trang chủ điều hướng theo vai trò. `next` chỉ nhận đường dẫn nội bộ (chống open redirect).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL("/login?error=callback", origin));
}
