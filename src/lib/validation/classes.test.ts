import { describe, expect, it } from "vitest";
import { classSchema, memberTransitions, studentSchema } from "./classes";

describe("Dữ liệu lớp học", () => {
  const fields = { name: "  Toán 8  ", description: "  ", join_mode: "approval" };

  it("chuẩn hóa tên, mô tả và sĩ số không giới hạn", () => {
    expect(classSchema.parse({ ...fields, capacity: "" })).toEqual({
      name: "Toán 8", description: null, join_mode: "approval", capacity: null,
    });
  });

  it.each(["0", "-1", "2.5", "2147483648"])("từ chối sĩ số %s", (capacity) => {
    expect(classSchema.safeParse({ ...fields, capacity }).success).toBe(false);
  });

  it("chấp nhận sĩ số nguyên dương và cách tham gia tự động", () => {
    expect(classSchema.parse({ ...fields, capacity: "30", join_mode: "auto" }).capacity).toBe(30);
  });
});

describe("Hồ sơ và thành viên", () => {
  const fields = { full_name: "  Học sinh A ", email: "", phone: "0901234567", student_code: " 001 " };

  it("giữ số 0 đầu và lưu email trống dưới dạng null", () => {
    expect(studentSchema.parse(fields)).toEqual({
      full_name: "Học sinh A", email: null, phone: "0901234567", student_code: "001",
    });
  });

  it("từ chối hồ sơ thiếu tên hoặc sai email", () => {
    expect(studentSchema.safeParse({ ...fields, full_name: " " }).success).toBe(false);
    expect(studentSchema.safeParse({ ...fields, email: "khong-hop-le" }).success).toBe(false);
  });

  it("chỉ cho phép ghi danh lại từ trạng thái đã rời lớp", () => {
    expect(memberTransitions.removed).toEqual(["active"]);
  });
});
