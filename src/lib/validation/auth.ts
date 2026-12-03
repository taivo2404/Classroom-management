import * as z from "zod";

export const ACCOUNT_TYPES = ["teacher", "student"] as const;
export type AccountTypeInput = (typeof ACCOUNT_TYPES)[number];

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Email không hợp lệ." }));

export const SignupSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { error: "Họ tên cần ít nhất 2 ký tự." })
    .max(80, { error: "Họ tên tối đa 80 ký tự." }),
  email,
  // 72 ký tự là giới hạn của bcrypt mà Supabase Auth dùng.
  password: z
    .string()
    .min(8, { error: "Mật khẩu cần ít nhất 8 ký tự." })
    .max(72, { error: "Mật khẩu tối đa 72 ký tự." })
    .regex(/[A-Za-z]/, { error: "Mật khẩu cần có ít nhất một chữ cái." })
    .regex(/[0-9]/, { error: "Mật khẩu cần có ít nhất một chữ số." }),
  // Chỉ nhận đúng hai giá trị. 'admin' hay bất kỳ giá trị nào khác đều bị từ chối.
  accountType: z.enum(ACCOUNT_TYPES, { error: "Hãy chọn vai trò của bạn." }),
  // Vai trò không đổi được sau khi tạo (D-06) nên bắt buộc người dùng xác nhận.
  roleLockedAck: z.literal("on", { error: "Hãy xác nhận bạn hiểu vai trò không thể đổi sau này." }),
});
export type SignupInput = z.infer<typeof SignupSchema>;

export const LoginSchema = z.object({
  email,
  password: z.string().min(1, { error: "Hãy nhập mật khẩu." }).max(72),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ConfirmSignupSchema = z.object({
  email,
  token: z.string().trim().regex(/^\d{6}$/, { error: "Hãy nhập mã xác nhận gồm 6 chữ số." }),
});
