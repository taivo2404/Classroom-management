import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];

export async function listClasses(client: Client, workspaceId: string, status: "active" | "archived" | "all", search: string, page: number) {
  const size = 30;
  let query = client.from("classes").select("id, name, description, status, capacity", { count: "exact" })
    .eq("workspace_id", workspaceId).is("deleted_at", null);
  if (status !== "all") query = query.eq("status", status);
  if (search) query = query.ilike("name", "%" + search.replace(/[\\%_]/g, "\\$&") + "%");
  const { data, error, count } = await query.order("name").order("id").range((page - 1) * size, page * size - 1);
  if (error) throw new Error("Không tải được danh sách lớp.");
  return { classes: data, hasNext: (count ?? 0) > page * size };
}

export async function getClass(client: Client, workspaceId: string, classId: string) {
  const { data, error } = await client.from("classes").select("*")
    .eq("workspace_id", workspaceId).eq("id", classId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("Không tải được thông tin lớp.");
  return data;
}

export async function getRoster(client: Client, workspaceId: string, classId: string, page: number) {
  const size = 30;
  const members = client.from("class_members")
    .select("id, status, students(full_name, student_code, id)", { count: "exact" })
    .eq("workspace_id", workspaceId).eq("class_id", classId)
    .order("joined_at", { ascending: false }).order("id").range((page - 1) * size, page * size - 1);
  const active = client.from("class_members").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).eq("class_id", classId).eq("status", "active");
  const [roster, seats] = await Promise.all([members, active]);
  if (roster.error || seats.error) throw new Error("Không tải được danh sách học sinh của lớp.");
  return { members: roster.data, active: seats.count ?? 0, hasNext: (roster.count ?? 0) > page * size };
}

export async function saveClass(client: Client, workspaceId: string, fields: Omit<Tables["classes"]["Insert"], "workspace_id">, id?: string) {
  const table = client.from("classes");
  const query = id
    ? table.update(fields).eq("workspace_id", workspaceId).eq("id", id).is("deleted_at", null)
    : table.insert({ ...fields, workspace_id: workspaceId });
  return query.select("id").maybeSingle();
}

export function changeClassStatus(client: Client, workspaceId: string, id: string, status: "active" | "archived") {
  return client.from("classes").update({ status }).eq("workspace_id", workspaceId)
    .eq("id", id).is("deleted_at", null).select("id").maybeSingle();
}

export function classError(error: { code: string; message: string } | null, duplicate: string) {
  if (error?.code === "23505") return duplicate;
  if (error?.message === "CLASS_FULL") return "Lớp đã đủ sĩ số.";
  if (error?.message === "CLASS_ARCHIVED") return "Lớp đã lưu trữ hoặc đã bị xóa.";
  return "Không lưu được thay đổi. Vui lòng thử lại.";
}

export async function getClassActivity(client: Client, workspaceId: string, classId: string) {
  const [schedule, activity] = await Promise.all([
    client.from("class_sessions").select("id, title, starts_at").eq("workspace_id", workspaceId)
      .eq("class_id", classId).eq("status", "scheduled").gte("starts_at", new Date().toISOString())
      .order("starts_at").limit(5),
    client.from("class_members").select("id, status, updated_at, students(full_name)")
      .eq("workspace_id", workspaceId).eq("class_id", classId).order("updated_at", { ascending: false }).limit(5),
  ]);
  if (schedule.error || activity.error) throw new Error("Không tải được lịch hoặc hoạt động của lớp.");
  return { schedule: schedule.data, activity: activity.data };
}

export async function countPendingClassRequests(client: Client, workspaceId: string, classId: string) {
  const result = await client.from("join_requests").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).eq("class_id", classId).eq("status", "pending");
  if (result.error) throw new Error("Không tải được số yêu cầu tham gia.");
  return result.count ?? 0;
}

export function softDeleteClass(client: Client, workspaceId: string, classId: string) {
  return client.from("classes").update({ status: "archived", deleted_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId).eq("id", classId).is("deleted_at", null).select("id").maybeSingle();
}
