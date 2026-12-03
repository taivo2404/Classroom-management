import { describe, expect, it } from "vitest";
import { datetime, sessionSchema } from "./schedule";

describe("Lịch học theo giờ Việt Nam", () => {
  it("lưu 18:00 Việt Nam thành 11:00 UTC", () => {
    expect(datetime.parse("2026-12-03T18:00").toISOString()).toBe("2026-12-03T11:00:00.000Z");
  });
  it("từ chối ngày không tồn tại", () => {
    expect(datetime.safeParse("2026-02-30T18:00").success).toBe(false);
  });
  it("từ chối buổi học kết thúc trước khi bắt đầu", () => {
    expect(sessionSchema.safeParse({ title: "Buổi học", starts_at: "2026-12-03T18:00", ends_at: "2026-12-03T17:00", status: "scheduled" }).success).toBe(false);
  });
});
