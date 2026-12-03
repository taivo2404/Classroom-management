import "server-only";
import type { CourseClient } from "./courses";
import type { Database } from "@/lib/supabase/database.types";

type Session = Database["public"]["Tables"]["class_sessions"]["Insert"];

export async function scheduleForClass(client: CourseClient, workspace: string, classId: string) {
  const result = await client.from("class_sessions").select("*").eq("workspace_id", workspace).eq("class_id", classId)
    .order("starts_at", { ascending: false }).limit(100);
  if (result.error) throw new Error("Không tải được lịch học.");
  return result.data;
}

export function saveSession(client: CourseClient, data: Session, id: string | null) {
  const { workspace_id, class_id, ...details } = data;
  const table = client.from("class_sessions");
  return (id ? table.update(details).eq("workspace_id", workspace_id).eq("class_id", class_id).eq("id", id)
    : table.insert(data)).select("id").maybeSingle();
}

export async function sessionRoster(client: CourseClient, workspace: string, classId: string, sessionId: string) {
  const [session, members, attendance] = await Promise.all([
    client.from("class_sessions").select("*").eq("workspace_id", workspace).eq("class_id", classId).eq("id", sessionId).maybeSingle(),
    client.from("class_members").select("student_id,status,students(full_name,student_code)")
      .eq("workspace_id", workspace).eq("class_id", classId).order("id"),
    client.from("attendance").select("student_id,status,note").eq("workspace_id", workspace).eq("session_id", sessionId),
  ]);
  if (session.error || members.error || attendance.error) throw new Error("Không tải được điểm danh.");
  if (!session.data) return null;
  return { session: session.data, roster: members.data.flatMap((member) => {
    const marked = attendance.data.find((item) => item.student_id === member.student_id);
    return member.students && (member.status === "active" || marked) ? [{ ...member, marked }] : [];
  }) };
}
