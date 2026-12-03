"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { attendanceSchema, sessionSchema } from "@/lib/validation/schedule";
import { getClass } from "@/server/classes";
import { saveSession, sessionRoster } from "@/server/schedule";
import { requireTeacherWorkspace } from "@/server/session";
import { str, type FormState } from "./form-state";

const pathFor = (classId: string) => "/teacher/classes/" + classId + "/schedule";
const valid = (value: string) => idSchema.safeParse(value).success;

export async function saveSessionAction(classId: string, id: string | null, _state: FormState, form: FormData): Promise<FormState> {
  const { id: workspace } = await requireTeacherWorkspace();
  const data = sessionSchema.safeParse(Object.fromEntries(["title", "starts_at", "ends_at", "status"].map((key) => [key, str(form, key)])));
  if (!valid(classId) || (id !== null && !valid(id)) || !data.success) return { message: "Nhập tên buổi và giờ kết thúc sau giờ bắt đầu." };
  const client = await createClient();
  const classroom = await getClass(client, workspace, classId);
  if (!classroom || (id === null && classroom.status !== "active")) return { message: "Không thể thêm buổi học cho lớp này." };
  const result = await saveSession(client, {
    ...data.data, workspace_id: workspace, class_id: classId,
    starts_at: data.data.starts_at.toISOString(), ends_at: data.data.ends_at.toISOString(),
  }, id);
  if (!result.data) return { message: "Không lưu được buổi học." };
  redirect(pathFor(classId));
}

export async function markAttendanceAction(classId: string, sessionId: string, student: string, _state: FormState, form: FormData): Promise<FormState> {
  const { id: workspace } = await requireTeacherWorkspace();
  const status = attendanceSchema.safeParse(str(form, "status"));
  const note = str(form, "note").trim();
  if (![classId, sessionId, student].every(valid) || !status.success || note.length > 500) return { message: "Điểm danh không hợp lệ." };
  const client = await createClient();
  if (!await sessionRoster(client, workspace, classId, sessionId)) return { message: "Không tìm thấy buổi học." };
  const result = await client.rpc("save_attendance", { p_session_id: sessionId, p_student_id: student, p_status: status.data, p_note: note || undefined });
  if (result.error) return { message: "Không lưu được điểm danh. Kiểm tra thành viên và trạng thái buổi học." };
  redirect(pathFor(classId) + "/" + sessionId);
}
