import { signStudentAsset } from "@/lib/access/lesson";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getSessionContext } from "@/server/session";
import { mediaError, streamLessonMedia } from "@/server/stream-lesson-media";

export async function GET(request: Request, { params }: { params: Promise<{ lessonId: string; assetId: string }> }) {
  const session = await getSessionContext();
  const { lessonId, assetId } = await params;
  if (session?.accountType !== "student" || !idSchema.safeParse(lessonId).success || !idSchema.safeParse(assetId).success) {
    return mediaError(404);
  }
  const result = await signStudentAsset(await createClient(), lessonId, assetId);
  return result.status === 307 ? streamLessonMedia(request, result.url) : mediaError(result.status);
}

export const HEAD = GET;
