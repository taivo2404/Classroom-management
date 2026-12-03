export type AccountType = "teacher" | "student";

/** Trang đích sau đăng nhập theo vai trò (PRD mục 3, D-06). */
export function landingPath(ctx: { accountType: AccountType; hasWorkspace: boolean }): string {
  if (ctx.accountType === "student") return "/student";
  return ctx.hasWorkspace ? "/teacher" : "/onboarding";
}

/**
 * Chỉ nhận đường dẫn nội bộ cho tham số `next` (chống open redirect).
 * Từ chối: URL tuyệt đối, "//host", "/\host", ký tự điều khiển.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}

const PROTECTED_PREFIXES = ["/teacher", "/student", "/onboarding"] as const;

/** Dùng cho kiểm tra lạc quan ở proxy.ts. Quyết định quyền thật nằm ở src/server/session.ts. */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
