import { describe, expect, it } from "vitest";
import { isValidSlug, slugify, SLUG_MAX } from "./slug";

describe("slugify", () => {
  it("bỏ dấu tiếng Việt", () => {
    expect(slugify("Toán cô Lan")).toBe("toan-co-lan");
    expect(slugify("Lập trình C++ cơ bản")).toBe("lap-trinh-c-co-ban");
  });
  it("đổi đ/Đ thành d", () => {
    expect(slugify("Đỗ Văn Tài")).toBe("do-van-tai");
    expect(slugify("đại số")).toBe("dai-so");
  });
  it("gộp ký tự lạ thành một dấu gạch và cắt đầu/cuối", () => {
    expect(slugify("  --Lý   thầy_Bình!!  ")).toBe("ly-thay-binh");
  });
  it("cắt theo độ dài tối đa và không để dấu gạch ở cuối", () => {
    const out = slugify("a".repeat(47) + " b" + " c".repeat(10));
    expect(out.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(out.endsWith("-")).toBe(false);
  });
  it("chuỗi chỉ có ký tự lạ cho ra chuỗi rỗng", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("")).toBe("");
  });
  it("kết quả luôn khớp CHECK của DB khi không rỗng", () => {
    for (const s of ["Toán 10A1", "Văn – Sử – Địa", "Ôn thi THPT 2027", "Nguyễn Thị Ánh"]) {
      const slug = slugify(s);
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });
});

describe("isValidSlug", () => {
  it("chấp nhận slug hợp lệ", () => {
    expect(isValidSlug("toan-co-lan")).toBe(true);
    expect(isValidSlug("abc")).toBe(true);
  });
  it("từ chối quá ngắn, quá dài, sai ký tự, gạch ở biên", () => {
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("a".repeat(SLUG_MAX + 1))).toBe(false);
    expect(isValidSlug("Toan-co")).toBe(false);
    expect(isValidSlug("-abc")).toBe(false);
    expect(isValidSlug("abc-")).toBe(false);
    expect(isValidSlug("a--b")).toBe(false);
  });
  it("từ chối slug dành riêng", () => {
    expect(isValidSlug("admin")).toBe(false);
    expect(isValidSlug("login")).toBe(false);
  });
});
