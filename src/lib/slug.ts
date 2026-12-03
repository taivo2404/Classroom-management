/**
 * Slug của workspace. Phải khớp CHECK trong DB: ^[a-z0-9]+(-[a-z0-9]+)*$
 * (supabase/migrations/20261114000100_schema.sql, bảng workspaces).
 */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MIN = 3;
export const SLUG_MAX = 48;

/** Các slug dành riêng cho đường dẫn của hệ thống, tránh đụng route sau này. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "admin", "api", "app", "auth", "login", "signup", "logout", "onboarding",
  "teacher", "student", "support", "static", "assets", "www", "classhub", "settings",
]);

/** "Toán cô Lan" -> "toan-co-lan". Bỏ dấu tiếng Việt, đ/Đ -> d. */
export function slugify(input: string, maxLength: number = SLUG_MAX): string {
  const base = input
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, maxLength).replace(/-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return (
    slug.length >= SLUG_MIN &&
    slug.length <= SLUG_MAX &&
    SLUG_PATTERN.test(slug) &&
    !RESERVED_SLUGS.has(slug)
  );
}
