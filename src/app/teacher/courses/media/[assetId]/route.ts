import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { signTeacherMedia } from "@/server/lesson-media";
import { getSessionContext } from "@/server/session";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const session = await getSessionContext();
  const { assetId } = await params;
  if (!session || session.accountType !== "teacher" || !session.workspace || !idSchema.safeParse(assetId).success) {
    return new Response(null, { status: 404, headers });
  }
  const url = await signTeacherMedia(await createClient(), session.workspace.id, assetId);
  return url ? new Response(null, { status: 307, headers: { ...headers, Location: url } })
    : new Response(null, { status: 404, headers });
}
