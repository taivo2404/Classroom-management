import "server-only";
import type { CourseClient } from "./courses";

export async function teacherOverview(client: CourseClient, id: string) {
  const now = new Date();
  const end = new Date(now.getTime() + 7 * 86400000);
  const [classes, courses, orders, requests, schedule] = await Promise.all([
    client.from("classes").select("id", { count: "exact", head: true }).eq("workspace_id", id).eq("status", "active").is("deleted_at", null),
    client.from("courses").select("id", { count: "exact", head: true }).eq("workspace_id", id).is("deleted_at", null),
    client.from("orders").select("id", { count: "exact", head: true }).eq("workspace_id", id).in("status", ["awaiting_verification", "needs_review"]),
    client.from("join_requests").select("id", { count: "exact", head: true }).eq("workspace_id", id).eq("status", "pending"),
    client.from("class_sessions").select("id,class_id,title,starts_at").eq("workspace_id", id).eq("status", "scheduled")
      .gte("starts_at", now.toISOString()).lt("starts_at", end.toISOString()).order("starts_at").limit(20),
  ]);
  if (classes.error || courses.error || orders.error || requests.error || schedule.error) throw new Error("Không tải được tổng quan.");
  return { classes: classes.count ?? 0, courses: courses.count ?? 0, orders: orders.count ?? 0, requests: requests.count ?? 0, schedule: schedule.data };
}

export async function classReport(client: CourseClient, id: string) {
  const pageSize = 500;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const result = await client.rpc("class_learning_report", { p_class_id: id })
      .order("full_name").order("student_id").range(offset, offset + pageSize - 1);
    if (result.error) throw new Error("Không tải được báo cáo lớp.");
    rows.push(...result.data);
    if (result.data.length < pageSize) return rows;
  }
}

export async function courseReport(client: CourseClient, workspace: string, id: string) {
  const [progress, grants, links, classes, students] = await Promise.all([
    client.rpc("course_learning_report", { p_course_id: id }),
    client.from("course_access_grants").select("id,student_id,status,source,expires_at").eq("workspace_id", workspace).eq("course_id", id),
    client.from("class_courses").select("id,class_id").eq("workspace_id", workspace).eq("course_id", id).eq("status", "active"),
    client.from("classes").select("id,name,status").eq("workspace_id", workspace).is("deleted_at", null).order("name"),
    client.from("students").select("id,full_name,student_code").eq("workspace_id", workspace).eq("status", "active").order("full_name"),
  ]);
  if (progress.error || grants.error || links.error || classes.error || students.error) throw new Error("Không tải được báo cáo khóa học.");
  return { progress: progress.data, grants: grants.data, links: links.data, classes: classes.data, students: students.data };
}

export async function auditLogs(client: CourseClient, workspace: string, page: number) {
  const limit = 40;
  const result = await client.from("audit_logs").select("id,action,actor_role,entity_type,reason,created_at", { count: "exact" })
    .eq("workspace_id", workspace).order("created_at", { ascending: false }).order("id").range((page - 1) * limit, page * limit - 1);
  if (result.error) throw new Error("Không tải được nhật ký.");
  return { rows: result.data, hasNext: (result.count ?? 0) > page * limit };
}
