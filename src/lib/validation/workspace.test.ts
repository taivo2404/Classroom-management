import { describe, expect, it } from "vitest";
import { CreateWorkspaceSchema } from "./workspace";

describe("CreateWorkspaceSchema", () => {
  it("chấp nhận và chuẩn hóa dữ liệu hợp lệ", () => {
    const r = CreateWorkspaceSchema.safeParse({ name: " Toán cô Lan ", slug: " Toan-Co-Lan " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({ name: "Toán cô Lan", slug: "toan-co-lan" });
  });
  it.each(["ab", "co dau cach", "Có-dấu", "-a-b", "a--b", "a".repeat(49), "admin", "login"])(
    "từ chối slug %j",
    (slug) => {
      expect(CreateWorkspaceSchema.safeParse({ name: "Lớp A", slug }).success).toBe(false);
    },
  );
  it("từ chối tên quá ngắn hoặc quá dài", () => {
    expect(CreateWorkspaceSchema.safeParse({ name: "A", slug: "abc" }).success).toBe(false);
    expect(CreateWorkspaceSchema.safeParse({ name: "x".repeat(81), slug: "abc" }).success).toBe(false);
  });
});
