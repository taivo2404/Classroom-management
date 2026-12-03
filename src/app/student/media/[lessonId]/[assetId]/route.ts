import { signStudentAsset } from "@/lib/access/lesson";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getSessionContext } from "@/server/session";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
export async function GET(_request: Request, { params }: { params: Promise<{ lessonId: string; assetId: string }> }) {
  const session = await getSessionContext();
  const { lessonId, assetId } = await params;
  if (session?.accountType !== "student" || !idSchema.safeParse(lessonId).success || !idSchema.safeParse(assetId).success) {
    return new Response(null, { status: 404, headers });
  }
  const result = await signStudentAsset(await createClient(), lessonId, assetId);
  return result.status === 307
    ? new Response(null, { status: 307, headers: { ...headers, Location: result.url } })
    : new Response(null, { status: result.status, headers });
}
