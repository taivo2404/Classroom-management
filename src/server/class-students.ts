import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];

export async function findAvailableStudents(client: Client, workspaceId: string, classId: string, search: string, preselected?: string) {
  const query = client.from("students")
    .select("id, full_name, student_code, class_members()")
    .eq("workspace_id", workspaceId).eq("status", "active")
    .eq("class_members.class_id", classId).is("class_members", null)
  if (preselected) query.eq("id", preselected);
  else if (search) query.ilike("full_name", "%" + search.replace(/[\\%_]/g, "\\$&") + "%");
  const { data, error } = await query.order("full_name").order("id").limit(30);
  if (error) throw new Error("Không tìm được hồ sơ học sinh.");
  return data;
}

export function createStudent(client: Client, workspaceId: string, fields: Omit<Tables["students"]["Insert"], "workspace_id">) {
  return client.from("students").insert({ ...fields, workspace_id: workspaceId }).select("id").single();
}

export async function addMember(client: Client, workspaceId: string, classId: string, studentId: string) {
  const { data, error } = await client.from("students").select("id")
    .eq("workspace_id", workspaceId).eq("id", studentId).eq("status", "active").maybeSingle();
  if (error || !data) return { error, data: null };
  return client.from("class_members").insert({ workspace_id: workspaceId, class_id: classId, student_id: studentId })
    .select("id").single();
}

export function changeMemberStatus(client: Client, workspaceId: string, classId: string, memberId: string,
  current: NonNullable<Tables["class_members"]["Update"]["status"]>,
  status: NonNullable<Tables["class_members"]["Update"]["status"]>) {
  return client.from("class_members").update({ status })
    .eq("workspace_id", workspaceId).eq("class_id", classId).eq("id", memberId).eq("status", current)
    .select("id").maybeSingle();
}

export async function getStudentInClass(client: Client, workspaceId: string, classId: string, studentId: string) {
  const { data, error } = await client.from("class_members")
    .select("status, source, joined_at, removed_at, students(full_name, email, phone, student_code, status, user_id)")
    .eq("workspace_id", workspaceId).eq("class_id", classId).eq("student_id", studentId).maybeSingle();
  if (error) throw new Error("Không tải được hồ sơ học sinh.");
  return data;
}

export async function getStudentActivity(client: Client, workspaceId: string, classId: string, studentId: string) {
  const attendance = client.from("attendance")
    .select("id, status, class_sessions!inner(title, starts_at)")
    .eq("workspace_id", workspaceId).eq("student_id", studentId).eq("class_sessions.class_id", classId)
    .order("marked_at", { ascending: false }).limit(10);
  const progress = client.from("lesson_progress").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).eq("student_id", studentId);
  const [records, started, completed] = await Promise.all([
    attendance,
    progress.neq("status", "not_started"),
    client.from("lesson_progress").select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId).eq("student_id", studentId).eq("status", "completed"),
  ]);
  if (records.error || started.error || completed.error) throw new Error("Không tải được chuyên cần hoặc tiến độ học.");
  return { attendance: records.data, started: started.count ?? 0, completed: completed.count ?? 0 };
}
