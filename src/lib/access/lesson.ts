import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";
import type { CourseClient } from "@/server/courses";

export async function signStudentAsset(client: CourseClient, lessonId: string, assetId: string) {
  const allowed = await client.rpc("get_lesson_assets", { p_lesson_id: lessonId });
  if (!allowed.data?.some((asset) => asset.id === assetId)) return { status: 404 } as const;

  const token = process.env.CLASSHUB_STORAGE_SIGNER_JWT;
  if (!token) return { status: 503 } as const;
  const env = getEnv();
  const signer = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    accessToken: async () => token,
  });
  const key = await signer.rpc("get_signable_lesson_key", { p_lesson_id: lessonId, p_asset_id: assetId });
  if (!key.data) return { status: key.error ? 503 : 404 } as const;
  const signed = await signer.storage.from("lesson-media").createSignedUrl(key.data, 120);
  return signed.data ? { status: 307, url: signed.data.signedUrl } as const : { status: 503 } as const;
}
