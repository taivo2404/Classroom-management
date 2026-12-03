import "server-only";
import * as z from "zod";

const EnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  // Khóa "publishable" (hoặc khóa anon cũ). KHÔNG BAO GIỜ đặt service_role ở đây.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  CLASSHUB_MAILPIT_URL: z.httpUrl().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Đọc lúc chạy (không lúc build) để `next build` không cần biến môi trường. */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    CLASSHUB_MAILPIT_URL: process.env.CLASSHUB_MAILPIT_URL || undefined,
  });
  if (!parsed.success) {
    const fields = Object.keys(z.flattenError(parsed.error).fieldErrors).join(", ");
    throw new Error(`Thiếu hoặc sai biến môi trường: ${fields}. Xem .env.example.`);
  }
  cached = parsed.data;
  return cached;
}
