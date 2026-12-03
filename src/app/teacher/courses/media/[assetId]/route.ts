import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { signTeacherMedia } from "@/server/lesson-media";
import { getSessionContext } from "@/server/session";
import { mediaError, streamLessonMedia } from "@/server/stream-lesson-media";

export async function GET(request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const session = await getSessionContext();
  const { assetId } = await params;
  if (!session || session.accountType !== "teacher" || !session.workspace || !idSchema.safeParse(assetId).success) {
    return mediaError(404);
  }
  const url = await signTeacherMedia(await createClient(), session.workspace.id, assetId);
  return url ? streamLessonMedia(request, url) : mediaError(404);
}

export const HEAD = GET;
