import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Client Supabase chạy với JWT của người dùng (RLS áp dụng).
 * Gọi trong Server Component, Server Action, Route Handler.
 * KHÔNG dùng khóa service_role ở đây; nếu cần, tạo module riêng và xin phép trước (CLAUDE.md).
 */
export async function createClient() {
  // Khởi tạo Supabase Auth trong request để SDK đọc thời gian ở đúng giai đoạn render.
  await connection();
  const cookieStore = await cookies();
  const env = getEnv();
  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Component không ghi được cookie. Bỏ qua: proxy.ts đã làm mới phiên.
          }
        },
      },
    },
  );
}
