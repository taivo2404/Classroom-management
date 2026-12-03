import "server-only";
import type { CourseClient } from "./courses";

export function activeCourseGrants(client: CourseClient, courseId: string) {
  return client.from("course_access_grants").select("id, source, expires_at").eq("course_id", courseId).eq("status", "active")
    .or("expires_at.is.null,expires_at.gt." + new Date().toISOString());
}

export async function studentCourse(client: CourseClient, courseId: string) {
  const [course, grants, sections, lessons] = await Promise.all([
    client.from("courses").select("id, title, description").eq("id", courseId).is("deleted_at", null).maybeSingle(),
    activeCourseGrants(client, courseId).limit(1),
    client.from("course_sections").select("id, title").eq("course_id", courseId).order("position").order("id"),
    client.from("lessons").select("id, title, section_id").eq("course_id", courseId).eq("status", "published")
      .is("deleted_at", null).order("position").order("id"),
  ]);
  if (course.error || grants.error || sections.error || lessons.error) throw new Error("Không tải được khóa học.");
  if (!course.data || !grants.data.length) return null;
  const ids = lessons.data.map((lesson) => lesson.id);
  const progress = ids.length ? await client.from("lesson_progress").select("lesson_id, status, updated_at")
    .in("lesson_id", ids).order("updated_at", { ascending: false }) : { data: [], error: null };
  if (progress.error) throw new Error("Không tải được tiến độ.");
  return { course: course.data, sections: sections.data, lessons: lessons.data, progress: progress.data };
}

export async function lastVideoSegment(client: CourseClient, lessonId: string, videoIds: string[]) {
  if (!videoIds.length) return null;
  const { data, error } = await client.from("video_watch_segments").select("asset_id, end_sec")
    .eq("lesson_id", lessonId).in("asset_id", videoIds)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Không tải được vị trí xem video.");
  return data;
}

export async function studentClass(client: CourseClient, classId: string) {
  const classroom = await client.from("classes").select("id, name, description").eq("id", classId).is("deleted_at", null).maybeSingle();
  if (classroom.error) throw new Error("Không tải được lớp.");
  if (!classroom.data) return null;
  const [schedule, attendance] = await Promise.all([
    client.from("class_sessions").select("id, title, starts_at, ends_at, status").eq("class_id", classId).order("starts_at", { ascending: false }).limit(100),
    client.from("attendance").select("session_id, status, note, class_sessions!inner(class_id)").eq("class_sessions.class_id", classId),
  ]);
  if (schedule.error || attendance.error) throw new Error("Không tải được lịch học và điểm danh.");
  return { classroom: classroom.data, schedule: schedule.data, attendance: attendance.data };
}
