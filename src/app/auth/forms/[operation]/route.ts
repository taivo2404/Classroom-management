import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { authenticateAccount, confirmSignup, registerAccount, resendSignupEmail } from "@/server/auth";

const handlers = new Map([
  ["signup", registerAccount],
  ["login", authenticateAccount],
  ["confirm", confirmSignup],
  ["resend", resendSignupEmail],
]);

export async function POST(request: NextRequest, { params }: RouteContext<"/auth/forms/[operation]">) {
  const { operation } = await params;
  const handle = handlers.get(operation);
  if (!handle) return new Response(null, { status: 404 });

  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  // Trình duyệt tự đặt Fetch Metadata. Khi thiếu header này, kiểm tra Origin đúng URL của ứng dụng.
  const authorized = origin && (fetchSite === "same-origin" || (
    !fetchSite && (origin === request.nextUrl.origin || origin === new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin)
  ));
  const contentType = request.headers.get("content-type")?.split(";", 1)[0];
  if (!authorized || contentType !== "application/x-www-form-urlencoded") {
    return NextResponse.json({ message: "Yêu cầu không hợp lệ. Hãy tải lại trang rồi thử lại." }, { status: 403 });
  }

  const reader = request.body?.pipeThrough(new TextDecoderStream()).getReader();
  let body = "";
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      body += value;
      if (body.length > 16_384) {
        await reader.cancel();
        return NextResponse.json({ message: "Biểu mẫu quá dài." }, { status: 413 });
      }
    }
  }

  const form = new FormData();
  for (const [name, value] of new URLSearchParams(body)) form.append(name, value);
  const result = await handle(form);
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get("accept") === "application/json") {
    return NextResponse.json(result, { status: "redirectTo" in result ? 200 : 422, headers });
  }

  if ("redirectTo" in result) {
    return new Response(null, { status: 303, headers: { ...headers, Location: result.redirectTo } });
  }
  const messages = [result.message, ...Object.values(result.errors ?? {}).flat()]
    .filter((message) => typeof message === "string")
    .map((message) => "<li>" + message.replaceAll("&", "&amp;").replaceAll("<", "&lt;") + "</li>")
    .join("");
  const returnPath = operation === "confirm" || operation === "resend"
    ? `/check-email?email=${encodeURIComponent(String(form.get("email") ?? ""))}`
    : `/${operation}`;
  return new Response(
    `<!doctype html><html lang="vi"><meta charset="utf-8"><title>ClassHub</title><h1>Kiểm tra biểu mẫu</h1><ul>${messages}</ul><a href="${returnPath}">Quay lại</a></html>`,
    { status: 422, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}
