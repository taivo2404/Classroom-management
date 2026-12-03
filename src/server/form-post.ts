import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import type { FormResult } from "@/actions/form-state";
import { getEnv } from "@/lib/env";

export async function handleFormPost(
  request: NextRequest,
  handle: (form: FormData) => Promise<FormResult>,
  returnPath: (form: FormData) => string,
  bodyLimit = 16_384,
) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  // Codespaces có thể đổi host nội bộ. Trình duyệt vẫn xác định được nguồn của yêu cầu.
  const allowed = origin && (fetchSite === "same-origin" || (
    !fetchSite && (origin === request.nextUrl.origin || origin === new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin)
  ));
  const contentType = request.headers.get("content-type")?.split(";", 1)[0];
  if (!allowed || contentType !== "application/x-www-form-urlencoded") {
    return NextResponse.json({ message: "Yêu cầu không hợp lệ. Hãy tải lại trang rồi thử lại." }, { status: 403 });
  }

  const reader = request.body?.pipeThrough(new TextDecoderStream()).getReader();
  let body = "";
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      body += value;
      if (body.length > bodyLimit) {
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
  return new Response(
    `<!doctype html><html lang="vi"><meta charset="utf-8"><title>ClassHub</title><h1>Kiểm tra biểu mẫu</h1><ul>${messages}</ul><a href="${returnPath(form)}">Quay lại</a></html>`,
    { status: 422, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}
