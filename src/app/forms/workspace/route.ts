import type { NextRequest } from "next/server";
import * as z from "zod";
import { str, type FormResult } from "@/actions/form-state";
import { createClient } from "@/lib/supabase/server";
import { CreateWorkspaceSchema } from "@/lib/validation/workspace";
import { handleFormPost } from "@/server/form-post";
import { getSessionContext, homePath } from "@/server/session";
import { createWorkspace } from "@/server/workspaces";

export function POST(request: NextRequest) {
  return handleFormPost(request, submitWorkspace, () => "/onboarding");
}

async function submitWorkspace(formData: FormData): Promise<FormResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { redirectTo: "/login?next=%2Fonboarding" };
  if (ctx.accountType !== "teacher" || ctx.workspace) return { redirectTo: homePath(ctx) };

  const raw = { name: str(formData, "name"), slug: str(formData, "slug") };
  const parsed = CreateWorkspaceSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  }

  const supabase = await createClient();
  const result = await createWorkspace(supabase, ctx.userId, parsed.data);
  if (result.ok || result.code === "ALREADY_HAS_WORKSPACE") return { redirectTo: "/teacher" };
  return result.code === "SLUG_TAKEN"
    ? { errors: { slug: [result.message] }, values: raw }
    : { message: result.message, values: raw };
}
