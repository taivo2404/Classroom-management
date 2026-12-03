import { describe, expect, it } from "vitest";
import { codespaceActionOrigin } from "./server-action-origin";

const codespaceUrl = new URL("https://classhub-dev-3000.app.github.dev");
const navigationHeaders = {
  "origin": "null",
  "sec-fetch-site": "same-origin",
  "content-type": "multipart/form-data; boundary=form",
};

describe("codespaceActionOrigin", () => {
  it("khôi phục nguồn cho biểu mẫu cùng nguồn trong Codespaces", () => {
    const headers = new Headers({ ...navigationHeaders, "x-forwarded-host": "localhost:3000" });
    expect(codespaceActionOrigin({ method: "POST", headers }, codespaceUrl)).toBe(codespaceUrl.origin);
    expect(headers.get("origin")).toBe("null");
  });

  it("khôi phục nguồn cho Server Action do JavaScript gửi", () => {
    const headers = new Headers({ ...navigationHeaders, "content-type": "text/plain", "next-action": "action" });
    expect(codespaceActionOrigin({ method: "POST", headers }, codespaceUrl)).toBe(codespaceUrl.origin);
  });

  it.each(["cross-site", "same-site", "none", ""])("giữ nguyên yêu cầu có Sec-Fetch-Site là %j", (site) => {
    const headers = new Headers({ ...navigationHeaders, "sec-fetch-site": site });
    expect(codespaceActionOrigin({ method: "POST", headers }, codespaceUrl)).toBeUndefined();
  });

  it("chỉ xử lý POST của Server Action trong Codespaces có Origin null", () => {
    const headers = new Headers(navigationHeaders);
    expect(codespaceActionOrigin({ method: "POST", headers }, undefined)).toBeUndefined();
    expect(codespaceActionOrigin({ method: "GET", headers }, codespaceUrl)).toBeUndefined();
    headers.set("origin", "https://example.com");
    expect(codespaceActionOrigin({ method: "POST", headers }, codespaceUrl)).toBeUndefined();
    headers.set("origin", "null");
    headers.set("content-type", "application/x-www-form-urlencoded");
    expect(codespaceActionOrigin({ method: "POST", headers }, codespaceUrl)).toBeUndefined();
  });
});
