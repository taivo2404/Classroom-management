import "server-only";

import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { classStatusSchema, idSchema, memberStatusSchema, memberTransitions, studentSchema } from "@/lib/validation/classes";
import { changeClassStatus, classError, getClass, softDeleteClass } from "@/server/classes";
import { addMember, changeMemberStatus, createStudent } from "@/server/class-students";
import { str, type FormResult } from "@/actions/form-state";

const classList = "/teacher/classes";

export async function classStatusAction(workspace: string, id: string, form: FormData): Promise<FormResult> {
  const status = classStatusSchema.safeParse(str(form, "status"));
  if (!idSchema.safeParse(id).success || !status.success) return { message: "Trạng thái lớp không hợp lệ." };
  const result = await changeClassStatus(await createClient(), workspace, id, status.data);
  if (!result.data) return { message: classError(result.error, "Không lưu được trạng thái lớp.") };
  return { redirectTo: classList + "/" + id };
}

export async function createStudentAction(workspace: string, classId: string, form: FormData): Promise<FormResult> {
  if (!idSchema.safeParse(classId).success) return { message: "Lớp không hợp lệ." };
  const raw = Object.fromEntries(Object.keys(studentSchema.shape).map((key) => [key, str(form, key)]));
  const parsed = studentSchema.safeParse(raw);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  const client = await createClient();
  if (!await getClass(client, workspace, classId)) return { message: "Không tìm thấy lớp.", values: raw };
  const result = await createStudent(client, workspace, parsed.data);
  if (!result.data) return { message: classError(result.error, "Mã học sinh đã được sử dụng."), values: raw };
  return { redirectTo: classList + "/" + classId + "/students?student=" + result.data.id };
}

export async function addMemberAction(workspace: string, classId: string, form: FormData): Promise<FormResult> {
  const student = idSchema.safeParse(str(form, "student"));
  if (!idSchema.safeParse(classId).success || !student.success) return { message: "Chọn một học sinh để thêm vào lớp." };
  const result = await addMember(await createClient(), workspace, classId, student.data);
  if (!result.data) return { message: classError(result.error, "Học sinh đã có trong danh sách lớp.") };
  return { redirectTo: classList + "/" + classId + "/students/" + student.data };
}

export async function memberStatusAction(workspace: string, classId: string, memberId: string, current: string,

  form: FormData): Promise<FormResult> {
  const from = memberStatusSchema.safeParse(current);
  const to = memberStatusSchema.safeParse(str(form, "status"));
  if (!idSchema.safeParse(classId).success || !idSchema.safeParse(memberId).success ||
      !from.success || !to.success || !memberTransitions[from.data].some((status) => status === to.data)) {
    return { message: "Thay đổi trạng thái không hợp lệ." };
  }
  const result = await changeMemberStatus(await createClient(), workspace, classId, memberId, from.data, to.data);
  if (!result.data) return { message: result.error
    ? classError(result.error, "Học sinh đã có trong danh sách lớp.")
    : "Trạng thái đã thay đổi. Hãy tải lại trang." };
  return { redirectTo: classList + "/" + classId + "/students" };
}

export async function deleteClassAction(workspace: string, id: string, form: FormData): Promise<FormResult> {
  if (!idSchema.safeParse(id).success || form.get("confirmed") !== "on") return { message: "Xác nhận lớp muốn xóa." };
  const result = await softDeleteClass(await createClient(), workspace, id);
  if (!result.data) return { message: "Không xóa được lớp." };
  return { redirectTo: classList };
}
