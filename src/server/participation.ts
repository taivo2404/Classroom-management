import "server-only";
import type { CourseClient } from "./courses";

export async function classParticipation(client: CourseClient, workspace: string, classId: string) {
  const [courses, links, codes, requests, students] = await Promise.all([
    client.from("courses").select("id, title, status").eq("workspace_id", workspace).is("deleted_at", null).order("title"),
    client.from("class_courses").select("id, course_id").eq("workspace_id", workspace).eq("class_id", classId).eq("status", "active"),
    client.from("invite_codes").select("id, code, status, max_uses, used_count, expires_at").eq("workspace_id", workspace)
      .eq("class_id", classId).order("created_at", { ascending: false }).limit(50),
    client.rpc("pending_class_requests", { p_class_id: classId }).limit(100),
    client.from("students").select("id,full_name,student_code").eq("workspace_id", workspace)
      .eq("status", "active").is("user_id", null).order("full_name").limit(200),
  ]);
  if (courses.error || links.error || codes.error || requests.error || students.error) throw new Error("Không tải được thông tin tham gia lớp.");
  return { courses: courses.data, links: links.data, codes: codes.data, requests: requests.data, students: students.data };
}

export async function updateClassCourse(client: CourseClient, workspace: string, classId: string, id: string, remove: boolean) {
  if (remove) return client.from("class_courses").update({ status: "removed" }).eq("workspace_id", workspace)
    .eq("class_id", classId).eq("id", id).eq("status", "active").select("id").maybeSingle();
  return client.from("class_courses").insert({ workspace_id: workspace, class_id: classId, course_id: id }).select("id").single();
}

export async function studentLibrary(client: CourseClient) {
  const [courses, grants, classes, requests] = await Promise.all([
    client.from("courses").select("id, title, description, status").is("deleted_at", null).order("title"),
    client.from("course_access_grants").select("course_id, expires_at").eq("status", "active")
      .or("expires_at.is.null,expires_at.gt." + new Date().toISOString()),
    client.from("classes").select("id, name, description").is("deleted_at", null).order("name"),
    client.from("join_requests").select("id, status, created_at").order("created_at", { ascending: false }).limit(20),
  ]);
  if (courses.error || grants.error || classes.error || requests.error) throw new Error("Không tải được thư viện học.");
  const expiry = new Map<string, string | null>();
  for (const grant of grants.data) {
    const previous = expiry.get(grant.course_id);
    if (previous === undefined || grant.expires_at === null || (previous !== null && grant.expires_at > previous)) {
      expiry.set(grant.course_id, grant.expires_at);
    }
  }
  return { courses: courses.data.filter((course) => expiry.has(course.id)).map((course) => ({ ...course, expires: expiry.get(course.id) })),
    classes: classes.data, requests: requests.data };
}

export async function inviteRpc(client: CourseClient, command: "revoke" | "approve" | "reject", id: string, options: { reason?: string; student?: string }) {
  if (command === "revoke") return client.rpc("revoke_invite_code", { p_code_id: id, p_reason: options.reason });
  return client.rpc("decide_join_request", { p_request_id: id, p_approve: command === "approve", p_student_id: options.student });
}
