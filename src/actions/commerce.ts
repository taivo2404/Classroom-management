"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { amount, commerceError } from "@/lib/validation/commerce";
import { requireStudent } from "@/server/session";
import { str, type FormState } from "./form-state";

const valid = (value: string) => idSchema.safeParse(value).success;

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
