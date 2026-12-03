"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { CreateWorkspaceSchema } from "@/lib/validation/workspace";
import { requireTeacher } from "@/server/session";
import { createWorkspace } from "@/server/workspaces";
import { str, type FormState } from "./form-state";

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // Xác thực lại ở chính hành động này (không tin client, không tin proxy).
  const ctx = await requireTeacher();
  if (ctx.workspace) redirect("/teacher");

  const raw = { name: str(formData, "name"), slug: str(formData, "slug") };
  const parsed = CreateWorkspaceSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  }

  const supabase = await createClient();
  const result = await createWorkspace(supabase, ctx.userId, parsed.data);
  if (!result.ok) {
    if (result.code === "ALREADY_HAS_WORKSPACE") redirect("/teacher");
    return result.code === "SLUG_TAKEN"
      ? { errors: { slug: [result.message] }, values: raw }
      : { message: result.message, values: raw };
  }
  redirect("/teacher");
}
