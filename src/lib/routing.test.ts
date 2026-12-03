import { describe, expect, it } from "vitest";
import { isProtectedPath, landingPath, safeNextPath } from "./routing";

describe("landingPath", () => {
  it("học sinh vào /student", () => {
    expect(landingPath({ accountType: "student", hasWorkspace: false })).toBe("/student");
  });
  it("giáo viên chưa có workspace vào /onboarding", () => {
    expect(landingPath({ accountType: "teacher", hasWorkspace: false })).toBe("/onboarding");
  });
  it("giáo viên đã có workspace vào /teacher", () => {
    expect(landingPath({ accountType: "teacher", hasWorkspace: true })).toBe("/teacher");
  });
});

describe("safeNextPath (chống open redirect)", () => {
  it("giữ đường dẫn nội bộ", () => {
    expect(safeNextPath("/teacher")).toBe("/teacher");
    expect(safeNextPath("/teacher?tab=lop")).toBe("/teacher?tab=lop");
  });
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "teacher",
    "/ok\nSet-Cookie: x=1",
    "",
  ])("từ chối %j", (bad) => {
    expect(safeNextPath(bad, "/")).toBe("/");
  });
  it("dùng giá trị mặc định khi thiếu", () => {
    expect(safeNextPath(null, "/home")).toBe("/home");
    expect(safeNextPath(undefined)).toBe("/");
  });
});

describe("isProtectedPath", () => {
  it("nhận diện các vùng cần đăng nhập", () => {
    expect(isProtectedPath("/teacher")).toBe(true);
    expect(isProtectedPath("/teacher/lop-hoc")).toBe(true);
    expect(isProtectedPath("/student")).toBe(true);
    expect(isProtectedPath("/onboarding")).toBe(true);
  });
  it("không chặn trang công khai và không khớp nhầm tiền tố", () => {
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/signup")).toBe(false);
    expect(isProtectedPath("/auth/callback")).toBe(false);
    expect(isProtectedPath("/teachers")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
  });
});
