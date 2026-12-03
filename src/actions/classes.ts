"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { classSchema, classStatusSchema, idSchema, memberStatusSchema, memberTransitions, studentSchema } from "@/lib/validation/classes";
import { requireTeacherWorkspace } from "@/server/session";
import { changeClassStatus, classError, getClass, saveClass, softDeleteClass } from "@/server/classes";
import { addMember, changeMemberStatus, createStudent } from "@/server/class-students";
import { str, type FormState } from "./form-state";

const classList = "/teacher/classes";

export async function saveClassAction(id: string | null, _previous: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  if (id !== null && !idSchema.safeParse(id).success) return { message: "Lớp không hợp lệ." };
  const raw = Object.fromEntries(Object.keys(classSchema.shape).map((key) => [key, str(form, key)]));
  const parsed = classSchema.safeParse(raw);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  const result = await saveClass(await createClient(), workspace.id, parsed.data, id ?? undefined);
  if (!result.data) return { message: classError(result.error, "Lớp đã tồn tại."), values: raw };
  redirect(classList + "/" + result.data.id);
}

export async function classStatusAction(id: string, _previous: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  const status = classStatusSchema.safeParse(str(form, "status"));
  if (!idSchema.safeParse(id).success || !status.success) return { message: "Trạng thái lớp không hợp lệ." };
  const result = await changeClassStatus(await createClient(), workspace.id, id, status.data);
  if (!result.data) return { message: classError(result.error, "Không lưu được trạng thái lớp.") };
  redirect(classList + "/" + id);
}

export async function createStudentAction(classId: string, _previous: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  if (!idSchema.safeParse(classId).success) return { message: "Lớp không hợp lệ." };
  const raw = Object.fromEntries(Object.keys(studentSchema.shape).map((key) => [key, str(form, key)]));
  const parsed = studentSchema.safeParse(raw);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  const client = await createClient();
  if (!await getClass(client, workspace.id, classId)) return { message: "Không tìm thấy lớp.", values: raw };
  const result = await createStudent(client, workspace.id, parsed.data);
  if (!result.data) return { message: classError(result.error, "Mã học sinh đã được sử dụng."), values: raw };
  redirect(classList + "/" + classId + "/students?student=" + result.data.id);
}

export async function addMemberAction(classId: string, _previous: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  const student = idSchema.safeParse(str(form, "student"));
  if (!idSchema.safeParse(classId).success || !student.success) return { message: "Chọn một học sinh để thêm vào lớp." };
  const result = await addMember(await createClient(), workspace.id, classId, student.data);
  if (!result.data) return { message: classError(result.error, "Học sinh đã có trong danh sách lớp.") };
  redirect(classList + "/" + classId + "/students/" + student.data);
}

export async function memberStatusAction(classId: string, memberId: string, current: string,
  _previous: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  const from = memberStatusSchema.safeParse(current);
  const to = memberStatusSchema.safeParse(str(form, "status"));
  if (!idSchema.safeParse(classId).success || !idSchema.safeParse(memberId).success ||
      !from.success || !to.success || !memberTransitions[from.data].some((status) => status === to.data)) {
    return { message: "Thay đổi trạng thái không hợp lệ." };
  }
  const result = await changeMemberStatus(await createClient(), workspace.id, classId, memberId, from.data, to.data);
  if (!result.data) return { message: result.error
    ? classError(result.error, "Học sinh đã có trong danh sách lớp.")
    : "Trạng thái đã thay đổi. Hãy tải lại trang." };
  redirect(classList + "/" + classId + "/students");
}

export async function deleteClassAction(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  if (!idSchema.safeParse(id).success || form.get("confirmed") !== "on") return { message: "Xác nhận lớp muốn xóa." };
  const result = await softDeleteClass(await createClient(), workspace.id, id);
  if (!result.data) return { message: "Không xóa được lớp." };
  redirect(classList);
}
