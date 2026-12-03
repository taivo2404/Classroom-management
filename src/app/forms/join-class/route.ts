import type { NextRequest } from "next/server";
import * as z from "zod";
import { str, type FormResult } from "@/actions/form-state";
import { createClient } from "@/lib/supabase/server";
import { handleFormPost } from "@/server/form-post";
import { getSessionContext, homePath } from "@/server/session";

export function POST(request: NextRequest) {
  return handleFormPost(request, joinClass, () => "/student");
}

async function joinClass(form: FormData): Promise<FormResult> {
  const session = await getSessionContext();
  if (!session) return { redirectTo: "/login?next=%2Fstudent" };
  if (session.accountType !== "student") return { redirectTo: homePath(session) };
  const code = str(form, "code").trim().toUpperCase();
  if (!z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/).safeParse(code).success) return { message: "Nhập mã mời gồm 8 ký tự." };
  const result = await (await createClient()).rpc("redeem_invite_code", { p_code: code });
  if (!result.data?.ok) {
    const messages: Record<string, string> = {
      CLASS_FULL: "Lớp đã đủ sĩ số.", ALREADY_MEMBER: "Bạn đã ở trong lớp này.",
      TOO_MANY_ATTEMPTS: "Bạn đã thử quá nhiều lần. Hãy thử lại sau.",
      INVALID_CODE: "Mã không hợp lệ, đã hết hạn hoặc hết lượt.",
    };
    return { message: messages[result.data?.error ?? ""] ?? "Không thể tham gia lớp." };
  }
  return { redirectTo: "/student?joined=" + (result.data.result === "pending" ? "pending" : "yes") };
}
