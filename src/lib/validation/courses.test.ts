import { describe, expect, it } from "vitest";
import { courseSchema, outlineSchema } from "./courses";

describe("Thông tin khóa học", () => {
  const fields = { title: " Toán 8 ", category: " Toán ", description: "", objectives: "", audience: "" };

  it("chuẩn hóa trường trống và khoảng trắng", () => {
    expect(courseSchema.parse({ ...fields, cover_url: "" })).toMatchObject({
      title: "Toán 8", category: "Toán", description: null, cover_url: null,
    });
  });

  it.each(["http://example.com/a.png", "javascript:alert(1)", "https://user:pw@example.com/a.png"])(
    "từ chối URL ảnh %s",
    (cover_url) => expect(courseSchema.safeParse({ ...fields, cover_url }).success).toBe(false),
  );

  it("chấp nhận ảnh HTTPS", () => {
    expect(courseSchema.parse({ ...fields, cover_url: "https://example.com/a.png" }).cover_url)
      .toBe("https://example.com/a.png");
  });
});

describe("Thứ tự chương và bài học", () => {
  it("chuyển số thứ tự thành số nguyên", () => {
    expect(outlineSchema.parse({ title: "Chương 1", position: "0" }).position).toBe(0);
  });

  it.each(["", "-1", "1.5", "10000000"])("từ chối thứ tự %s", (position) => {
    expect(outlineSchema.safeParse({ title: "Chương 1", position }).success).toBe(false);
  });
});
