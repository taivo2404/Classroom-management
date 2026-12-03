"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { getCourse } from "@/server/courses";
import { inviteRpc, updateClassCourse } from "@/server/participation";
import { requireStudent, requireTeacherWorkspace } from "@/server/session";
import { str, type FormState } from "./form-state";

const id = (value: unknown) => idSchema.safeParse(value).success;
const inviteLimits = z.object({
  uses: z.union([z.literal(""), z.string().regex(/^[1-9]\d{0,5}$/)]),
  hours: z.union([z.literal(""), z.string().regex(/^[1-9]\d{0,3}$/)]),
});
const inviteCommand = z.enum(["approve", "reject", "revoke"]);

export async function assignCourseAction(classId: string, remove: boolean, _state: FormState, form: FormData): Promise<FormState> {
  const workspace = await requireTeacherWorkspace();
  const target = str(form, "target");
  if (!id(classId) || !id(target)) return { message: "Chọn khóa học hợp lệ." };
  const client = await createClient();
  const classroom = await getClass(client, workspace.id, classId);
  if (!classroom || (!remove && (classroom.status !== "active" || !await getCourse(client, workspace.id, target)))) {
    return { message: "Lớp hoặc khóa học không còn sẵn sàng." };
  }
  const result = await updateClassCourse(client, workspace.id, classId, target, remove);
  if (!result.data) return { message: result.error?.code === "23505" ? "Khóa đã được gắn vào lớp." : "Không cập nhật được học liệu của lớp." };
  redirect("/teacher/classes/" + classId + "/access");
}

export async function createInviteAction(classId: string, _state: FormState, form: FormData): Promise<FormState> {
  await requireTeacherWorkspace();
  const limits = inviteLimits.safeParse({ uses: str(form, "uses"), hours: str(form, "hours") });
  if (!id(classId) || !limits.success) return { message: "Giới hạn sử dụng và thời hạn phải là số nguyên dương hoặc bỏ trống." };
  const { uses, hours } = limits.data;
  const result = await (await createClient()).rpc("create_invite_code", {
    p_class_id: classId, p_max_uses: uses ? Number(uses) : undefined,
    p_expires_at: hours ? new Date(Date.now() + Number(hours) * 3600000).toISOString() : undefined,
  });
  if (result.error) return { message: "Không tạo được mã. Kiểm tra lớp còn hoạt động." };
  redirect("/teacher/classes/" + classId + "/access");
}

export async function decideInviteAction(classId: string, target: string, operation: string, _state: FormState, form: FormData): Promise<FormState> {
  await requireTeacherWorkspace();
  const command = inviteCommand.safeParse(operation);
  if (!id(classId) || !id(target) || !command.success) return { message: "Yêu cầu không hợp lệ." };
  const student = str(form, "student");
  const reason = str(form, "reason").trim();
  if ((student && !id(student)) || reason.length > 500) return { message: "Hồ sơ hoặc lý do không hợp lệ." };
  const result = await inviteRpc(await createClient(), command.data, target, { student: student || undefined, reason: reason || undefined });
  if (result.error) return { message: result.error.message === "CLASS_FULL" ? "Lớp đã đủ sĩ số." : "Không thể cập nhật mã hoặc yêu cầu tham gia." };
  redirect("/teacher/classes/" + classId + "/access");
}

export async function redeemInviteAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireStudent();
  const code = str(form, "code").trim().toUpperCase();
  if (!z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/).safeParse(code).success) return { message: "Nhập mã mời gồm 8 ký tự." };
  const result = await (await createClient()).rpc("redeem_invite_code", { p_code: code });
  if (!result.data?.ok) {
    const messages: Record<string, string> = {
      CLASS_FULL: "Lớp đã đủ sĩ số.", ALREADY_MEMBER: "Bạn đã ở trong lớp này.",
      TOO_MANY_ATTEMPTS: "Bạn đã thử quá nhiều lần. Hãy thử lại sau.",
      INVALID_CODE: "Mã không hợp lệ, đã hết hạn hoặc hết lượt.",
    };
    return { message: messages[result.data?.error ?? ""] ?? "Không thể tham gia lớp." };
  }
  redirect("/student?joined=" + (result.data.result === "pending" ? "pending" : "yes"));
}
