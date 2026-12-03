import "server-only";

import { revalidatePath } from "next/cache";
import { validateImport, type ImportRows } from "@/lib/import/students";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";

export async function previewImport(workspace: string, classId: string, rows: ImportRows) {
  if (!idSchema.safeParse(classId).success) return { error: "Tệp có dữ liệu vượt giới hạn hoặc không hợp lệ." };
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
  return { rows: validateImport(rows, existing) };
}

export async function commitImport(classId: string, rows: ImportRows) {
  if (!idSchema.safeParse(classId).success) return { error: "Tệp không hợp lệ." };
  const checked = validateImport(rows);
  const approved = checked.flatMap((row) => row.data ? [row.data] : []);
  if (!approved.length) return { error: "Không có dòng hợp lệ để nhập." };
  const response = await (await createClient()).rpc("import_class_students", { p_class_id: classId, p_rows: approved });
  if (response.error) return { error: "Không nhập được học sinh. Kiểm tra lớp còn hoạt động." };
  revalidatePath("/teacher/classes/" + classId + "/students");
  return { rows: response.data };
}
