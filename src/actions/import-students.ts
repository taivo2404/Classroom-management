"use server";

import { revalidatePath } from "next/cache";
import { rowsSchema, validateImport, type ImportRows } from "@/lib/import/students";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

export async function previewImport(classId: string, rows: ImportRows) {
  const { id: workspace } = await requireTeacherWorkspace();
  const parsed = rowsSchema.safeParse(rows);
  if (!idSchema.safeParse(classId).success || !parsed.success) return { error: "Tệp có dữ liệu vượt giới hạn hoặc không hợp lệ." };
  const client = await createClient();
  const classroom = await getClass(client, workspace, classId);
  if (classroom?.status !== "active") return { error: "Lớp không còn hoạt động." };
  const existing: { email: string | null; student_code: string | null }[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const result = await client.from("students").select("email,student_code").eq("workspace_id", workspace)
      .order("id").range(offset, offset + size - 1);
    if (result.error) return { error: "Không kiểm tra được hồ sơ đã có." };
    existing.push(...result.data);
    if (result.data.length < size) break;
  }
  return { rows: validateImport(parsed.data, existing) };
}

export async function commitImport(classId: string, rows: ImportRows) {
  await requireTeacherWorkspace();
  const parsed = rowsSchema.safeParse(rows);
  if (!idSchema.safeParse(classId).success || !parsed.success) return { error: "Tệp không hợp lệ." };
  const checked = validateImport(parsed.data);
  const approved = checked.flatMap((row) => row.data ? [row.data] : []);
  if (!approved.length) return { error: "Không có dòng hợp lệ để nhập." };
  const response = await (await createClient()).rpc("import_class_students", { p_class_id: classId, p_rows: approved });
  if (response.error) return { error: "Không nhập được học sinh. Kiểm tra lớp còn hoạt động." };
  revalidatePath("/teacher/classes/" + classId + "/students");
  return { rows: response.data };
}
