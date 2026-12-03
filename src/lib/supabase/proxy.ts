import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProtectedPath } from "@/lib/routing";
import type { Database } from "./database.types";

/**
 * Làm mới phiên Supabase mỗi request và chuyển hướng LẠC QUAN người chưa đăng nhập.
 * Đây KHÔNG phải kiểm soát truy cập: mọi trang/Server Action vẫn tự xác thực lại
 * bằng getUser() trong src/server/session.ts (Next.js docs: Proxy không thay thế authorization).
 */
export async function updateSession(request: NextRequest, actionOrigin?: string) {
  function continueRequest() {
    if (!actionOrigin) return NextResponse.next({ request });
    const headers = new Headers(request.headers);
    headers.set("origin", actionOrigin);
    return NextResponse.next({ request: { headers } });
  }

  let response = continueRequest();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response; // thiếu cấu hình: để trang báo lỗi rõ ràng

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = continueRequest();
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // getClaims() làm mới token hết hạn và kiểm chữ ký JWT; không gọi mạng khi chưa có phiên.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  if (!signedIn && isProtectedPath(request.nextUrl.pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(login);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }
  return response;
}
