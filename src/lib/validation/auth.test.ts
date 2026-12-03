import { describe, expect, it } from "vitest";
import { LoginSchema, SignupSchema } from "./auth";

const valid = {
  fullName: "  Nguyễn Thị Lan ",
  email: "  Lan@Example.COM ",
  password: "matkhau123",
  accountType: "teacher",
  roleLockedAck: "on",
};

describe("SignupSchema", () => {
  it("chấp nhận dữ liệu hợp lệ và chuẩn hóa họ tên, email", () => {
    const r = SignupSchema.safeParse(valid);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.fullName).toBe("Nguyễn Thị Lan");
      expect(r.data.email).toBe("lan@example.com");
    }
  });
  it("chỉ nhận teacher hoặc student cho vai trò (D-06)", () => {
    expect(SignupSchema.safeParse({ ...valid, accountType: "student" }).success).toBe(true);
    for (const bad of ["admin", "Teacher", "teacher ", "", "superuser"]) {
      expect(SignupSchema.safeParse({ ...valid, accountType: bad }).success).toBe(false);
    }
  });
  it("bắt buộc xác nhận vai trò không đổi được", () => {
    expect(SignupSchema.safeParse({ ...valid, roleLockedAck: "" }).success).toBe(false);
    expect(SignupSchema.safeParse({ ...valid, roleLockedAck: "off" }).success).toBe(false);
  });
  it("từ chối mật khẩu yếu", () => {
    for (const pw of ["short1", "chiconchucai", "123456789", "a1".repeat(40)]) {
      expect(SignupSchema.safeParse({ ...valid, password: pw }).success).toBe(false);
    }
  });
  it("từ chối email sai và họ tên quá ngắn", () => {
    expect(SignupSchema.safeParse({ ...valid, email: "khong-phai-email" }).success).toBe(false);
    expect(SignupSchema.safeParse({ ...valid, fullName: "A" }).success).toBe(false);
  });
});

describe("LoginSchema", () => {
  it("chấp nhận email + mật khẩu", () => {
    expect(LoginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });
  it("từ chối mật khẩu rỗng", () => {
    expect(LoginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
});
