import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { landingPath, type AccountType } from "@/lib/routing";

export type SessionContext = {
  userId: string;
  email: string | null;
  fullName: string | null;
  accountType: AccountType;
  platformRole: "user" | "admin";
  /** Chỉ giáo viên có; null nếu chưa tạo workspace. */
  workspace: { id: string; name: string; slug: string } | null;
};

/**
 * Nguồn sự thật về "ai đang đăng nhập" cho Server Component và Server Action.
 * Dùng getUser() (hỏi máy chủ Auth), KHÔNG dùng getSession() vì cookie có thể bị giả.
 * Mọi trang và hành động phải tự gọi hàm này; không dựa vào proxy.ts.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = data.user;

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("full_name, account_type, platform_role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw new Error(`Không đọc được hồ sơ: ${profileError.message}`);
  // Trigger on_auth_user_created luôn tạo public.users. Thiếu nghĩa là DB chưa áp migration.
  if (!profile) throw new Error("PROFILE_MISSING: chưa có dòng public.users cho tài khoản này.");

  let workspace: SessionContext["workspace"] = null;
  if (profile.account_type === "teacher") {
    const { data: ws, error: wsError } = await supabase
      .from("workspaces")
      .select("id, name, slug")
      .eq("owner_user_id", user.id)
      .maybeSingle();
    if (wsError) throw new Error(`Không đọc được workspace: ${wsError.message}`);
    workspace = ws;
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    fullName: profile.full_name,
    accountType: profile.account_type,
    platformRole: profile.platform_role,
    workspace,
  };
});

/** Trang đích của người dùng đang đăng nhập (theo vai trò và việc đã có workspace chưa). */
export function homePath(ctx: SessionContext): string {
  return landingPath({ accountType: ctx.accountType, hasWorkspace: ctx.workspace !== null });
}

export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  return ctx;
}

export async function requireTeacher(): Promise<SessionContext> {
  const ctx = await requireSession();
  if (ctx.accountType !== "teacher") redirect(homePath(ctx));
  return ctx;
}

export async function requireStudent(): Promise<SessionContext> {
  const ctx = await requireSession();
  if (ctx.accountType !== "student") redirect(homePath(ctx));
  return ctx;
}

export async function requireTeacherWorkspace() {
  const { workspace } = await requireTeacher();
  if (!workspace) redirect("/onboarding");
  return workspace;
}
