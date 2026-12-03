import * as z from "zod";

export const datetime = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).transform((value, context) => {
  const date = new Date(value + ":00+07:00");
  if (!Number.isFinite(date.getTime()) || localDateTime(date.toISOString()) !== value) {
    context.addIssue({ code: "custom", message: "Ngày giờ không hợp lệ." });
    return z.NEVER;
  }
  return date;
});
export const sessionSchema = z.object({
  title: z.string().trim().min(1).max(160), starts_at: datetime, ends_at: datetime,
  status: z.enum(["scheduled", "held", "cancelled"]),
}).refine((value) => value.ends_at > value.starts_at);
export const attendanceLabels = { present: "Có mặt", absent: "Vắng", late: "Đi muộn", excused: "Vắng có phép" };
export const sessionLabels = { scheduled: "Đã lên lịch", held: "Đã học", cancelled: "Đã hủy" };
export const attendanceSchema = z.enum(["present", "absent", "late", "excused"]);

export function localDateTime(value?: string) {
  return value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16) : undefined;
}
