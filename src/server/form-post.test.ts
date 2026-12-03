import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { isSameOriginForm, readFormPost } from "./form-post";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://classhub-3000.app.github.dev" }),
}));

const upstream = "http://localhost:3000/forms/teacher/class-status";

describe("gửi biểu mẫu qua cổng Codespaces", () => {
  it("chấp nhận biểu mẫu cùng nguồn khi proxy thay host và trình duyệt gửi Origin null", () => {
    const request = new Request(upstream, { headers: { origin: "null", "sec-fetch-site": "same-origin" } });
    expect(isSameOriginForm(request)).toBe(true);
  });

  it("dùng địa chỉ được cấu hình khi không có Sec-Fetch-Site", () => {
    const request = new Request(upstream, { headers: { origin: "https://classhub-3000.app.github.dev" } });
    expect(isSameOriginForm(request)).toBe(true);
    expect(isSameOriginForm(new Request(upstream, { headers: { origin: "null" } }))).toBe(false);
  });

  it.each(["cross-site", "same-site"])("từ chối biểu mẫu %s", (site) => {
    const request = new Request(upstream, { headers: { origin: "null", "sec-fetch-site": site } });
    expect(isSameOriginForm(request)).toBe(false);
  });

  it("giữ nguyên tệp multipart và các trường nhập liệu", async () => {
    const body = new FormData();
    body.append("duration", "5");
    body.append("file", new File(["%PDF-1.4"], "bài học.pdf", { type: "application/pdf" }));
    const request = new NextRequest(upstream, { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body });
    const form = await readFormPost(request, 4096, true);
    expect(form).toBeInstanceOf(FormData);
    if (!(form instanceof FormData)) return;
    expect(form.get("duration")).toBe("5");
    const file = form.get("file") as File;
    expect(file.name).toBe("bài học.pdf");
    expect(await file.text()).toBe("%PDF-1.4");
  });

  it("từ chối biểu mẫu vượt giới hạn ngay cả khi thiếu Content-Length", async () => {
    const request = new NextRequest(upstream, {
      method: "POST", headers: { "sec-fetch-site": "same-origin" },
      body: new URLSearchParams({ description: "ệ".repeat(100) }),
    });
    expect(await readFormPost(request, 80)).toMatchObject({ status: 413 });
  });
});
