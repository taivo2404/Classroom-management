import * as z from "zod";

export const idSchema = z.uuid();
export const classStatusSchema = z.enum(["active", "archived"]);
export const memberStatusSchema = z.enum(["active", "paused", "removed"]);

export const classSchema = z.object({
  name: z.string().trim().min(1, "Nhập tên lớp.").max(160, "Tên lớp tối đa 160 ký tự."),
  description: z.string().trim().max(4000, "Mô tả tối đa 4.000 ký tự.").transform((value) => value || null),
  capacity: z.string().trim().refine((value) => value === "" ||
    (/^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647),
    "Sĩ số phải là số nguyên dương.").transform((value) => value ? Number(value) : null),
  join_mode: z.enum(["approval", "auto"]),
});

export const studentSchema = z.object({
  full_name: z.string().trim().min(1, "Nhập họ tên học sinh.").max(160, "Họ tên tối đa 160 ký tự."),
  email: z.string().trim().pipe(z.union([z.literal(""), z.email("Email không hợp lệ.")]))
    .transform((value) => value || null),
  phone: z.string().trim().max(40, "Số điện thoại tối đa 40 ký tự.").transform((value) => value || null),
  student_code: z.string().trim().max(80, "Mã học sinh tối đa 80 ký tự.").transform((value) => value || null),
});

export const memberTransitions = {
  active: ["paused", "removed"],
  paused: ["active", "removed"],
  removed: ["active"],
} as const satisfies Record<z.infer<typeof memberStatusSchema>, readonly z.infer<typeof memberStatusSchema>[]>;
