"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { courseSchema, outlineSchema, publication, transitions, uploadTypes } from "@/lib/validation/courses";
import { changePublication, courseError, deleteCourseContent, getCourse, getLesson, saveCourse, saveOutline } from "@/server/courses";
import { retireUnfinishedMedia, uploadLessonMedia } from "@/server/lesson-media";
import { requireTeacherWorkspace } from "@/server/session";
import { str, type FormState } from "./form-state";

const base = "/teacher/courses/";

async function context() {
  const workspace = await requireTeacherWorkspace();
  return { workspace: workspace.id, client: await createClient() };
}

const validId = (value: string) => idSchema.safeParse(value).success;

export async function saveCourseAction(id: string | null, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  if (id !== null && !validId(id)) return { message: "Khóa học không hợp lệ." };
  const raw = Object.fromEntries(Object.keys(courseSchema.shape).map((key) => [key, str(form, key)]));
  const data = courseSchema.safeParse(raw);
  if (!data.success) return { errors: z.flattenError(data.error).fieldErrors, values: raw };
  const result = await saveCourse(client, workspace, data.data, id);
  if (!result.data) return { message: courseError(result.error), values: raw };
  redirect(base + result.data.id);
}

const targetSchema = z.union([
  z.object({ kind: z.literal("section"), id: idSchema.nullable() }),
  z.object({ kind: z.literal("lesson"), id: idSchema, section: idSchema.optional() }),
  z.object({ kind: z.literal("lesson"), id: z.null(), section: idSchema }),
]);

export async function saveOutlineAction(course: string, target: z.input<typeof targetSchema>, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  const parsed = targetSchema.safeParse(target);
  if (!validId(course) || !parsed.success || !await getCourse(client, workspace, course)) {
    return { message: "Không tìm thấy khóa học hoặc nội dung." };
  }
  const raw = { title: str(form, "title"), position: str(form, "position") };
  const data = outlineSchema.safeParse(raw);
  if (!data.success) return { errors: z.flattenError(data.error).fieldErrors, values: raw };
  const result = await saveOutline(client, workspace, course, data.data, parsed.data);
  if (!result.data) return { message: courseError(result.error), values: raw };
  redirect(base + course + (parsed.data.kind === "lesson" ? "/lessons/" + result.data.id : ""));
}

export async function publishAction(course: string, lesson: string | null, current: string, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  const from = publication.safeParse(current);
  const to = publication.safeParse(str(form, "status"));
  if (!validId(course) || (lesson !== null && !validId(lesson)) || !from.success || !to.success ||
      !transitions[from.data].some((status) => status === to.data) || !await getCourse(client, workspace, course)) {
    return { message: "Không thể đổi trạng thái nội dung này." };
  }
  const result = await changePublication(client, workspace, course, lesson, from.data, to.data);
  if (!result.data) return { message: courseError(result.error) };
  redirect(base + course + (lesson ? "/lessons/" + lesson : ""));
}

export async function uploadMediaAction(course: string, lesson: string, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  if (!validId(course) || !validId(lesson) || !await getCourse(client, workspace, course)) {
    return { message: "Không tìm thấy bài học." };
  }
  const target = await getLesson(client, workspace, course, lesson);
  if (!target || target.status === "published") return { message: "Hãy ẩn bài học trước khi thêm học liệu." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > 50 * 1024 * 1024 || !Object.hasOwn(uploadTypes, file.type)) {
    return { message: "Chọn video MP4, WebM hoặc PDF có dung lượng tối đa 50 MB." };
  }
  const mediaType = file.type as keyof typeof uploadTypes;
  const duration = str(form, "duration");
  if (uploadTypes[mediaType] === "video" && !z.string().regex(/^[1-9]\d{0,5}$/).safeParse(duration).success) {
    return { message: "Nhập thời lượng video theo giây để tính tiến độ." };
  }
  const result = await uploadLessonMedia(client, workspace, lesson, file, mediaType,
    uploadTypes[mediaType] === "video" ? Number(duration) : null);
  if (result.error) return { message: courseError(result.error) };
  if (result.status !== "ready") redirect(base + course + "/lessons/" + lesson + "?upload=failed");
  redirect(base + course + "/lessons/" + lesson);
}

export async function retireMediaAction(course: string, lesson: string, asset: string): Promise<FormState> {
  const { workspace, client } = await context();
  if (!validId(course) || !validId(lesson) || !validId(asset) || !await getCourse(client, workspace, course) ||
      !await getLesson(client, workspace, course, lesson)) return { message: "Không tìm thấy học liệu." };
  const result = await retireUnfinishedMedia(client, workspace, lesson, asset);
  if (!result.data) return { message: courseError(result.error) };
  redirect(base + course + "/lessons/" + lesson);
}

export async function updateDurationAction(course: string, lesson: string, asset: string, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  const duration = str(form, "duration");
  if (![course, lesson, asset].every(validId) || !z.string().regex(/^[1-9]\d{0,5}$/).safeParse(duration).success ||
      !await getLesson(client, workspace, course, lesson)) return { message: "Nhập thời lượng hợp lệ theo giây." };
  const owned = await client.from("lesson_assets").select("id").eq("workspace_id", workspace)
    .eq("id", asset).eq("lesson_id", lesson).maybeSingle();
  if (!owned.data) return { message: "Không tìm thấy video." };
  const result = await client.rpc("set_video_duration", { p_asset_id: asset, p_duration: Number(duration) });
  if (result.error) return { message: "Không lưu được thời lượng." };
  redirect(base + course + "/lessons/" + lesson);
}

export async function deleteCourseContentAction(course: string, lesson: string | null, _state: FormState, form: FormData): Promise<FormState> {
  const { workspace, client } = await context();
  if (!validId(course) || (lesson !== null && !validId(lesson)) || form.get("confirmed") !== "on" ||
      !await getCourse(client, workspace, course)) return { message: "Xác nhận nội dung muốn xóa." };
  const result = await deleteCourseContent(client, workspace, course, lesson);
  if (!result.data) return { message: result.error?.message === "COURSE_HAS_ENROLLMENTS"
    ? "Khóa đã từng có đơn hoặc quyền học. Hãy ẩn khóa nếu muốn dừng mở bán."
    : "Không xóa được nội dung này." };
  redirect(lesson ? base + course : "/teacher/courses");
}
