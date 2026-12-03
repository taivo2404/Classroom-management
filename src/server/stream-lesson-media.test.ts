import { afterEach, describe, expect, it, vi } from "vitest";
import { streamLessonMedia } from "./stream-lesson-media";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }) }));

const appUrl = "https://test-3000.app.github.dev/student/media/lesson/asset";
const signedUrl = "http://127.0.0.1:54321/storage/v1/object/sign/lesson-media/workspace/lesson/video.webm?token=test";

afterEach(() => vi.unstubAllGlobals());

describe("streamLessonMedia", () => {
  it("chuyển tiếp byte-range qua cùng nguồn và giữ URL ký ở máy chủ", async () => {
    const upstream = vi.fn(async () => new Response("abc", { status: 206, headers: {
      "Content-Type": "video/webm", "Content-Range": "bytes 0-2/100", "Content-Length": "3", "Accept-Ranges": "bytes",
      "Set-Cookie": "upstream=unused",
    } }));
    vi.stubGlobal("fetch", upstream);
    const request = new Request(appUrl, { headers: { Range: "bytes=0-2", Cookie: "browser=session" } });
    const result = await streamLessonMedia(request, signedUrl);
    expect(upstream).toHaveBeenCalledWith(new URL(signedUrl), expect.objectContaining({
      headers: new Headers({ Range: "bytes=0-2", "Accept-Encoding": "identity" }), redirect: "error",
    }));
    expect(result.status).toBe(206);
    expect(result.headers.get("content-range")).toBe("bytes 0-2/100");
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(result.headers.has("location")).toBe(false);
    expect(result.headers.has("set-cookie")).toBe(false);
    expect(await result.text()).toBe("abc");
  });

  it("trả 416 khi đoạn yêu cầu nằm ngoài tệp", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 416, headers: { "Content-Range": "bytes */5" } }));
    const result = await streamLessonMedia(new Request(appUrl, { headers: { Range: "bytes=10-" } }), signedUrl);
    expect(result.status).toBe(416);
    expect(result.headers.get("content-range")).toBe("bytes */5");
  });

  it("chỉ tải tệp đã ký của bucket học liệu từ máy chủ Supabase cấu hình", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const request = new Request(appUrl);
    expect((await streamLessonMedia(request, signedUrl.replace("127.0.0.1", "example.com"))).status).toBe(502);
    expect((await streamLessonMedia(request, signedUrl.replace("lesson-media", "other-bucket"))).status).toBe(502);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("từ chối nội dung HTML từ dịch vụ lưu trữ", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>Lỗi</html>", { headers: { "Content-Type": "text/html" } }));
    const result = await streamLessonMedia(new Request(appUrl), signedUrl);
    expect(result.status).toBe(502);
    expect(await result.text()).toBe("");
  });
});
