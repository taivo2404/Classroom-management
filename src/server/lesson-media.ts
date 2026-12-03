import "server-only";
import { randomUUID } from "node:crypto";
import { uploadTypes } from "@/lib/validation/courses";
import type { CourseClient } from "./courses";

const bucket = "lesson-media";
type UploadType = keyof typeof uploadTypes;

export async function getLessonMedia(client: CourseClient, workspace: string, lesson: string) {
  const { data, error } = await client.from("lesson_assets").select("id, kind, status, size_bytes, duration_sec")
    .eq("workspace_id", workspace).eq("lesson_id", lesson).is("retired_at", null).order("created_at");
  if (error) throw new Error("Không tải được học liệu.");
  return data;
}

export async function uploadLessonMedia(client: CourseClient, workspace: string, lesson: string, file: File, mime: UploadType, duration: number | null) {
  const key = [workspace, lesson, randomUUID()].join("/");
  const { data: asset, error } = await client.from("lesson_assets")
    .insert({ workspace_id: workspace, lesson_id: lesson, kind: uploadTypes[mime], storage_key: key, size_bytes: file.size, duration_sec: duration })
    .select("id").single();
  if (error) return { status: null, error };

  const { error: uploadError } = await client.storage.from(bucket).upload(key, file, { contentType: mime });
  const result = await client.rpc("finish_lesson_upload", { p_asset_id: asset.id, p_uploaded: !uploadError });
  return { status: result.data, error: result.error };
}

export function retireUnfinishedMedia(client: CourseClient, workspace: string, lesson: string, asset: string) {
  return client.from("lesson_assets").update({ retired_at: new Date().toISOString() })
    .eq("workspace_id", workspace).eq("lesson_id", lesson).eq("id", asset).neq("status", "ready")
    .is("retired_at", null).select("id").maybeSingle();
}

export async function signTeacherMedia(client: CourseClient, workspace: string, id: string) {
  const { data: asset } = await client.from("lesson_assets").select("storage_key, lesson_id")
    .eq("workspace_id", workspace).eq("id", id).eq("status", "ready").is("retired_at", null).maybeSingle();
  if (!asset?.storage_key?.startsWith(workspace + "/" + asset.lesson_id + "/")) return null;
  const { data: lesson } = await client.from("lessons").select("course_id")
    .eq("workspace_id", workspace).eq("id", asset.lesson_id).neq("status", "hidden").is("deleted_at", null).maybeSingle();
  if (!lesson) return null;
  const { data: course } = await client.from("courses").select("id").eq("workspace_id", workspace)
    .eq("id", lesson.course_id).is("deleted_at", null).maybeSingle();
  if (!course) return null;
  const { data } = await client.storage.from(bucket).createSignedUrl(asset.storage_key, 300);
  return data?.signedUrl ?? null;
}

export type AwaitedLessonMedia = Awaited<ReturnType<typeof getLessonMedia>>;
