import { describe, expect, it } from "vitest";
import { validateImport } from "./students";

describe("Xem trước học sinh từ Excel", () => {
  const row = { row_number: 2, full_name: " Học sinh ", email: "hoc@example.net", phone: "0900010000", student_code: "001" };
  it("giữ số không đầu", () => {
    expect(validateImport([row])[0].data).toMatchObject({ full_name: "Học sinh", phone: "0900010000", student_code: "001" });
  });
  it("phát hiện email trùng không phân biệt hoa thường", () => {
    const duplicate = { ...row, row_number: 4, email: "HOC@EXAMPLE.NET", student_code: "002" };
    expect(validateImport([row, duplicate])[1].error).toContain("Trùng email");
  });
  it("đối chiếu mã với hồ sơ hiện có", () => {
    expect(validateImport([row], [{ student_code: "001", email: null }])[0].error).toContain("mã học sinh");
  });
});
