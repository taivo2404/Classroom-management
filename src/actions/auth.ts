"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { getEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";
import { LoginSchema, SignupSchema } from "@/lib/validation/auth";
import { str, type FormState } from "./form-state";

const SIGNUP_ERRORS: Record<string, string> = {
  weak_password: "Mật khẩu quá yếu. Hãy dùng mật khẩu dài hơn.",
  email_address_invalid: "Email không hợp lệ.",
  over_email_send_rate_limit: "Hệ thống đang gửi quá nhiều email. Hãy thử lại sau ít phút.",
  over_request_rate_limit: "Bạn thao tác quá nhanh. Hãy thử lại sau ít phút.",
  signup_disabled: "Hiện chưa mở đăng ký tài khoản mới.",
};

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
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
  if (!data.session) redirect(`/check-email?email=${encodeURIComponent(email)}`);
  redirect("/");
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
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
  redirect(next);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
