"use server";

import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { requireSession } from "@/server/session";
import { str, type FormState } from "./form-state";

const valid = (value: string) => idSchema.safeParse(value).success;

export async function openSupportAction(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession();
  if (session.platformRole !== "admin") notFound();
  const workspace = str(form, "workspace").trim();
  const reason = str(form, "reason").trim();
  if (!valid(workspace) || !reason || reason.length > 500) return { message: "Nhập mã workspace và lý do hỗ trợ." };
  const result = await (await createClient()).rpc("admin_open_support_session", { p_workspace_id: workspace, p_reason: reason });
  if (!result.data) return { message: "Không mở được phiên hỗ trợ." };
  redirect("/support?session=" + result.data);
}
