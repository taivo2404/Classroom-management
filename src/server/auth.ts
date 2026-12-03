import "server-only";
import * as z from "zod";
import { getEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";
import { ConfirmSignupSchema, LoginSchema, SignupSchema } from "@/lib/validation/auth";
import { str, type FormState } from "@/actions/form-state";

type AuthResult = NonNullable<FormState> | { redirectTo: string };

const SIGNUP_ERRORS: Record<string, string> = {
  weak_password: "Mật khẩu quá yếu. Hãy dùng mật khẩu dài hơn.",
  email_address_invalid: "Email không hợp lệ.",
  over_email_send_rate_limit: "Hệ thống đang gửi quá nhiều email. Hãy thử lại sau ít phút.",
  over_request_rate_limit: "Bạn thao tác quá nhanh. Hãy thử lại sau ít phút.",
  signup_disabled: "Hiện chưa mở đăng ký tài khoản mới.",
};

export async function registerAccount(formData: FormData): Promise<AuthResult> {
  const raw = {
    fullName: str(formData, "fullName"),
    email: str(formData, "email"),
    password: str(formData, "password"),
    accountType: str(formData, "accountType"),
    roleLockedAck: str(formData, "roleLockedAck"),
  };
  const values = { fullName: raw.fullName, email: raw.email, accountType: raw.accountType };

  const parsed = SignupSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const { fullName, email, password, accountType } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${getEnv().NEXT_PUBLIC_SITE_URL}/auth/callback`,
      // Trigger app.handle_new_user chép account_type sang public.users MỘT LẦN (migration 4).
      data: { full_name: fullName, account_type: accountType },
    },
  });

  if (error) {
    return { message: SIGNUP_ERRORS[error.code ?? ""] ?? "Không tạo được tài khoản. Vui lòng thử lại.", values };
  }

  // Bật xác minh email thì chưa có session. Email đã tồn tại cũng rơi vào nhánh này
  // (Supabase che để chống dò email), nên trang check-email có gợi ý "thử đăng nhập".
  return { redirectTo: data.session ? "/" : `/check-email?email=${encodeURIComponent(email)}` };
}

export async function authenticateAccount(formData: FormData): Promise<AuthResult> {
  const raw = { email: str(formData, "email"), password: str(formData, "password") };
  const next = safeNextPath(str(formData, "next"));
  const values = { email: raw.email };

  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { message: "Bạn chưa xác nhận email. Hãy mở email xác nhận rồi đăng nhập lại.", values };
    }
    if (error.code === "over_request_rate_limit") {
      return { message: "Bạn thao tác quá nhanh. Hãy thử lại sau ít phút.", values };
    }
    // Cùng một thông báo cho sai email và sai mật khẩu để không lộ email nào đã đăng ký.
    return { message: "Email hoặc mật khẩu không đúng.", values };
  }
  return { redirectTo: next };
}

export async function confirmSignup(formData: FormData): Promise<AuthResult> {
  const parsed = ConfirmSignupSchema.safeParse({ email: str(formData, "email"), token: str(formData, "token") });
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "signup", ...parsed.data });
  if (error) return { message: "Mã xác nhận sai hoặc đã hết hạn. Hãy dùng mã mới nhất trong hộp thư." };
  return { redirectTo: "/" };
}

export async function resendSignupEmail(formData: FormData): Promise<AuthResult> {
  const email = ConfirmSignupSchema.shape.email.safeParse(str(formData, "email"));
  if (!email.success) return { message: "Email không hợp lệ. Hãy quay lại trang đăng ký." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.data,
    options: { emailRedirectTo: `${getEnv().NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });
  if (error?.status && error.status >= 500) return { message: "Không gửi lại được email. Hãy thử lại sau." };
  return { redirectTo: `/check-email?email=${encodeURIComponent(email.data)}&resent=1` };
}
