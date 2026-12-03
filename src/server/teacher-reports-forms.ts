import "server-only";

import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { getCourse } from "@/server/courses";
import { updateClassCourse } from "@/server/participation";
import { str, type FormResult } from "@/actions/form-state";

const valid = (value: string) => idSchema.safeParse(value).success;
const path = (course: string) => "/teacher/courses/" + course + "/access";

export async function assignFromCourseAction(workspace: string, course: string, remove: boolean, form: FormData): Promise<FormResult> {
  const classroom = str(form, "class");
  const link = str(form, "link");
  if (!valid(course) || !valid(classroom) || (remove && !valid(link))) return { message: "Chọn lớp hợp lệ." };
  const client = await createClient();
  const [courseRow, classRow] = await Promise.all([getCourse(client, workspace, course), getClass(client, workspace, classroom)]);
  if (!courseRow || !classRow || (!remove && classRow.status !== "active")) return { message: "Khóa hoặc lớp không còn sẵn sàng." };
  if (remove) {
    const verified = await client.from("class_courses").select("id").eq("workspace_id", workspace)
      .eq("course_id", course).eq("class_id", classroom).eq("id", link).maybeSingle();
    if (!verified.data) return { message: "Không tìm thấy liên kết." };
  }
  const result = await updateClassCourse(client, workspace, classroom, remove ? link : course, remove);
  if (!result.data) return { message: "Không thay đổi được liên kết khóa học." };
  return { redirectTo: path(course) };
}

export async function manualAccessAction(workspace: string, course: string, revoke: boolean, form: FormData): Promise<FormResult> {
  const target = str(form, "target");
  const reason = str(form, "reason").trim();
  const days = str(form, "days").trim();
  if (!valid(course) || !valid(target) || !reason || reason.length > 500 ||
      !z.string().regex(/^(?:[1-9]\d{0,3})?$/).safeParse(days).success) return { message: "Chọn hồ sơ hoặc quyền và nhập lý do." };
  const client = await createClient();
  if (!await getCourse(client, workspace, course)) return { message: "Không tìm thấy khóa học." };
  if (revoke) {
    const grant = await client.from("course_access_grants").select("id").eq("workspace_id", workspace)
      .eq("course_id", course).eq("id", target).maybeSingle();
    if (!grant.data) return { message: "Không tìm thấy quyền." };
  }
  const result = revoke ? await client.rpc("revoke_course_access", { p_grant_id: target, p_reason: reason })
    : await client.rpc("grant_course_access_manual", { p_student_id: target, p_course_id: course, p_reason: reason,
      p_expires_at: days ? new Date(Date.now() + Number(days) * 86400000).toISOString() : undefined });
  if (result.error) return { message: "Không cập nhật được quyền học." };
  return { redirectTo: path(course) };
}
