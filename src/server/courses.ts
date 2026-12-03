import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type CourseClient = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];

export async function listCourses(client: CourseClient, workspace: string, search: string, category: string, status: Tables["courses"]["Row"]["status"] | "", page: number) {
  const limit = 30;
  const query = client.from("courses").select("id, title, category, status", { count: "exact" })
    .eq("workspace_id", workspace).is("deleted_at", null);
  if (search) query.ilike("title", "%" + search.replace(/[\\%_]/g, "\\$&") + "%");
  if (category) query.eq("category", category);
  if (status) query.eq("status", status);
  const result = await query.order("title").order("id").range((page - 1) * limit, page * limit - 1);
  if (result.error) throw new Error("Không tải được khóa học.");
  return { courses: result.data, hasNext: (result.count ?? 0) > page * limit };
}

export async function getCourse(client: CourseClient, workspace: string, id: string) {
  const { data, error } = await client.from("courses").select("*")
    .eq("workspace_id", workspace).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("Không tải được khóa học.");
  return data;
}

export async function getOutline(client: CourseClient, workspace: string, course: string) {
  const [sections, lessons] = await Promise.all([
    client.from("course_sections").select("id, title, position").eq("workspace_id", workspace).eq("course_id", course)
      .order("position").order("created_at").order("id"),
    client.from("lessons").select("id, section_id, title, position, status").eq("workspace_id", workspace)
      .eq("course_id", course).is("deleted_at", null).order("position").order("created_at").order("id"),
  ]);
  if (sections.error || lessons.error) throw new Error("Không tải được nội dung khóa học.");
  return sections.data.map((section) => ({ ...section, lessons: lessons.data.filter((lesson) => lesson.section_id === section.id) }));
}

export async function getLesson(client: CourseClient, workspace: string, course: string, lesson: string) {
  const { data, error } = await client.from("lessons").select("*").eq("workspace_id", workspace)
    .eq("course_id", course).eq("id", lesson).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("Không tải được bài học.");
  return data;
}

export function saveCourse(client: CourseClient, workspace: string, fields: Omit<Tables["courses"]["Insert"], "workspace_id">, id: string | null) {
  const table = client.from("courses");
  return (id ? table.update(fields).eq("workspace_id", workspace).eq("id", id).is("deleted_at", null)
    : table.insert({ ...fields, workspace_id: workspace })).select("id").maybeSingle();
}

export function saveOutline(client: CourseClient, workspace: string, course: string,
  fields: { title: string; position: number }, target:
    | { kind: "section"; id: string | null }
    | { kind: "lesson"; id: string }
    | { kind: "lesson"; id: null; section: string }) {
  if (target.kind === "section") {
    const table = client.from("course_sections");
    return (target.id !== null ? table.update(fields).eq("workspace_id", workspace).eq("course_id", course).eq("id", target.id)
      : table.insert({ ...fields, workspace_id: workspace, course_id: course })).select("id").maybeSingle();
  }
  const table = client.from("lessons");
  return (target.id !== null ? table.update(fields).eq("workspace_id", workspace).eq("course_id", course).eq("id", target.id).is("deleted_at", null)
    : table.insert({ ...fields, workspace_id: workspace, course_id: course, section_id: target.section })).select("id").maybeSingle();
}

export function changePublication(client: CourseClient, workspace: string, course: string, lesson: string | null,
  before: Tables["courses"]["Row"]["status"], after: Tables["courses"]["Row"]["status"]) {
  const query = lesson ? client.from("lessons").update({ status: after }).eq("course_id", course).eq("id", lesson)
    : client.from("courses").update({ status: after }).eq("id", course);
  return query.eq("workspace_id", workspace).eq("status", before).is("deleted_at", null).select("id").maybeSingle();
}

export function courseError(error: { message: string } | null) {
  switch (error?.message) {
    case "LESSON_HAS_NO_ASSET": return "Bài học cần ít nhất một học liệu sẵn sàng.";
    case "LESSON_ASSET_NOT_READY": return "Còn học liệu chưa sẵn sàng. Hãy hoàn tất tải lên hoặc bỏ qua tệp lỗi.";
    case "LESSON_UPLOAD_REQUIRES_UNPUBLISHED": return "Hãy ẩn bài học trước khi thêm học liệu.";
    default: return "Không lưu được thay đổi. Hãy tải lại trang và thử lại.";
  }
}

export async function lessonProgressCount(client: CourseClient, workspace: string, lesson: string) {
  const result = await client.from("lesson_progress").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspace).eq("lesson_id", lesson);
  if (result.error) throw new Error("Không kiểm tra được tiến độ bài học.");
  return result.count ?? 0;
}

export function deleteCourseContent(client: CourseClient, workspace: string, course: string, lesson: string | null) {
  const changes = { deleted_at: new Date().toISOString() };
  const query = lesson ? client.from("lessons").update(changes).eq("course_id", course).eq("id", lesson)
    : client.from("courses").update(changes).eq("id", course);
  return query.eq("workspace_id", workspace).is("deleted_at", null).select("id").maybeSingle();
}
