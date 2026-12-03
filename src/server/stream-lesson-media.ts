import "server-only";
import { getEnv } from "@/lib/env";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const mediaTypes = new Set(["application/pdf", "video/mp4", "video/webm"]);

export function mediaError(status: number) {
  return new Response(null, { status, headers: privateHeaders });
}

export async function streamLessonMedia(request: Request, signedUrl: string) {
  const storage = new URL(getEnv().NEXT_PUBLIC_SUPABASE_URL.replace(/\/?$/, "/"));
  const url = URL.parse(signedUrl);
  const prefix = new URL("storage/v1/object/sign/lesson-media/", storage).pathname;
  if (!url || url.origin !== storage.origin || !url.pathname.startsWith(prefix) || url.username || url.password) {
    return mediaError(502);
  }

  const headers = new Headers({ "Accept-Encoding": "identity" });
  const range = request.headers.get("range");
  if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) headers.set("range", range);
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: request.signal,
    });
  } catch {
    return mediaError(502);
  }

  const contentRange = upstream.headers.get("content-range");
  if (upstream.status === 416) {
    await upstream.body?.cancel();
    return new Response(null, { status: 416, headers: contentRange
      ? { ...privateHeaders, "Content-Range": contentRange } : privateHeaders });
  }
  const mime = upstream.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if ((upstream.status !== 200 && upstream.status !== 206) || !mime || !mediaTypes.has(mime)) {
    await upstream.body?.cancel();
    return mediaError(upstream.status === 404 ? 404 : 502);
  }

  const output = new Headers({ ...privateHeaders, "Content-Type": mime });
  for (const name of ["Accept-Ranges", "Content-Range"]) {
    const value = upstream.headers.get(name);
    if (value) output.set(name, value);
  }
  const length = upstream.headers.get("content-length");
  if (length && !upstream.headers.get("content-encoding")) output.set("Content-Length", length);
  return new Response(upstream.body, { status: upstream.status, headers: output });
}
