import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import type { FormResult } from "@/actions/form-state";
import { getEnv } from "@/lib/env";

export async function readFormPost(
  request: NextRequest,
  bodyLimit = 16_384,
  multipart = false,
) {
  const contentType = request.headers.get("content-type");
  const mediaType = contentType?.split(";", 1)[0];
  if (!isSameOriginForm(request) || !contentType || mediaType !== (multipart ? "multipart/form-data" : "application/x-www-form-urlencoded")) {
    return NextResponse.json({ message: "Yêu cầu không hợp lệ. Hãy tải lại trang rồi thử lại." }, { status: 403 });
  }

  const tooLarge = () => NextResponse.json({ message: "Biểu mẫu quá dài." }, { status: 413 });
  if (Number(request.headers.get("content-length")) > bodyLimit) return tooLarge();
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > bodyLimit) {
      await reader.cancel();
      return tooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    return NextResponse.json({ message: "Không đọc được biểu mẫu." }, { status: 400 });
  }
}

export function isSameOriginForm(request: Request) {
  // Codespaces có thể đổi host nội bộ. Trình duyệt vẫn xác định được nguồn của yêu cầu.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) return fetchSite === "same-origin";
  const origin = request.headers.get("origin");
  return Boolean(origin && (origin === new URL(request.url).origin || origin === new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin));
}

export async function handleFormPost(
  request: NextRequest,
  handle: (form: FormData) => Promise<FormResult>,
  returnPath: (form: FormData) => string,
  bodyLimit?: number,
  multipart?: boolean,
) {
  const form = await readFormPost(request, bodyLimit, multipart);
  if (form instanceof Response) return form;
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
