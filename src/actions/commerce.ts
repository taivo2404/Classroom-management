"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { amount, bankSchema, commerceError, offeringSchema } from "@/lib/validation/commerce";
import { getOrders, saveBank, saveOffering, sellerData } from "@/server/commerce";
import { getCourse } from "@/server/courses";
import { requireStudent, requireTeacherWorkspace } from "@/server/session";
import { str, type FormState } from "./form-state";

const valid = (value: string) => idSchema.safeParse(value).success;
const teacherPath = (course: string) => "/teacher/courses/" + course + "/sales";

export async function saveBankAction(course: string, _state: FormState, form: FormData): Promise<FormState> {
  const { id: workspace } = await requireTeacherWorkspace();
  const settings = bankSchema.safeParse(Object.fromEntries(Object.keys(bankSchema.shape).map((key) => [key, str(form, key)])));
  if (!valid(course) || !settings.success) return { message: "Kiểm tra tên ngân hàng, số tài khoản và tên chủ tài khoản." };
  const client = await createClient();
  if (!await getCourse(client, workspace, course)) return { message: "Không tìm thấy khóa học." };
  if ((await saveBank(client, workspace, settings.data)).error) return { message: "Không lưu được thông tin chuyển khoản." };
  redirect(teacherPath(course));
}

export async function saveOfferingAction(course: string, id: string | null, _state: FormState, form: FormData): Promise<FormState> {
  const { id: workspace } = await requireTeacherWorkspace();
  const parsed = offeringSchema.safeParse(Object.fromEntries(Object.keys(offeringSchema.shape).map((key) => [key, str(form, key)])));
  if (!valid(course) || (id !== null && !valid(id)) || !parsed.success) return { message: "Kiểm tra tên gói, giá và thời hạn." };
  const client = await createClient();
  const target = await getCourse(client, workspace, course);
  if (!target) return { message: "Không tìm thấy khóa học." };
  const seller = await sellerData(client, workspace, course);
  const existing = id ? seller.offerings.find((offer) => offer.id === id) : null;
  if (id && !existing) return { message: "Không tìm thấy gói." };
  const data = parsed.data;
  const classId = existing ? existing.class_id : data.class_id;
  if (data.status === "on_sale" && (target.status !== "published" || !seller.bank ||
      (classId && !seller.classes.some((item) => item.id === classId && item.status === "active")))) {
    return { message: "Để mở bán, cần xuất bản khóa, lưu thông tin chuyển khoản và chọn lớp đang hoạt động nếu gói theo lớp." };
  }
  const result = await saveOffering(client, workspace, course, id, {
    ...data, course_id: course, workspace_id: workspace, class_id: classId, kind: classId ? "class_bound" : "self_paced",
    sale_starts_at: existing?.sale_starts_at ?? null, sale_ends_at: existing?.sale_ends_at ?? null,
  });
  if (!result.data) return { message: commerceError(result.error?.message) };
  redirect(teacherPath(course));
}

export async function createOrderAction(offering: string): Promise<FormState> {
  await requireStudent();
  if (!valid(offering)) return { message: "Gói không hợp lệ." };
  const client = await createClient();
  const expired = await client.rpc("expire_visible_orders");
  if (expired.error) return { message: "Không kiểm tra được các đơn quá hạn." };
  const result = await client.rpc("create_order", { p_offering_id: offering });
  if (!result.data) return { message: commerceError(result.error?.message) };
  redirect("/student/orders/" + result.data);
}

export async function studentOrderAction(order: string, command: "pay" | "cancel", _state: FormState, form: FormData): Promise<FormState> {
  await requireStudent();
  if (!valid(order) || !z.enum(["pay", "cancel"]).safeParse(command).success) return { message: "Đơn không hợp lệ." };
  const client = await createClient();
  const value = amount.safeParse(str(form, "amount"));
  const bankRef = str(form, "bank_ref").trim();
  if (command === "pay" && (!value.success || bankRef.length > 160)) return { message: "Kiểm tra số tiền và mã giao dịch." };
  const result = command === "pay" && value.success
    ? await client.rpc("record_payment", { p_order_id: order, p_amount_vnd: value.data, p_bank_ref: bankRef || undefined })
    : await client.rpc("cancel_order", { p_order_id: order });
  if (result.error) return { message: commerceError(result.error.message) };
  redirect("/student/orders/" + order);
}

export async function teacherOrderAction(order: string, command: string, _state: FormState, form: FormData): Promise<FormState> {
  const { id: workspace } = await requireTeacherWorkspace();
  const op = z.enum(["confirm", "reject", "refund", "pay"]).safeParse(command);
  const reason = str(form, "reason").trim();
  const bankRef = str(form, "bank_ref").trim();
  const value = amount.safeParse(str(form, "amount"));
  if (!valid(order) || !op.success || reason.length > 500 || bankRef.length > 160 ||
      ((op.data === "reject" || op.data === "refund") && !reason) ||
      ((op.data === "pay" || op.data === "refund") && !value.success)) return { message: "Kiểm tra số tiền, mã giao dịch và lý do." };
  const client = await createClient();
  if (!(await getOrders(client, workspace, order)).length) return { message: "Không tìm thấy đơn." };
  const result = op.data === "confirm" ? await client.rpc("confirm_order", { p_order_id: order, p_note: reason || undefined })
    : op.data === "reject" ? await client.rpc("reject_order", { p_order_id: order, p_reason: reason })
    : op.data === "pay" && value.success ? await client.rpc("record_payment", { p_order_id: order, p_amount_vnd: value.data, p_bank_ref: bankRef || undefined })
    : await client.rpc("record_refund", { p_order_id: order, p_amount_vnd: value.data!, p_reason: reason,
      p_revoke_access: form.get("revoke") === "on", p_remove_member: form.get("remove_member") === "on" });
  if (result.error) return { message: commerceError(result.error.message) };
  redirect("/teacher/orders/" + order);
}
