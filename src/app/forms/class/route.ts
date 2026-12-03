import type { NextRequest } from "next/server";
import * as z from "zod";
import { str, type FormResult } from "@/actions/form-state";
import { createClient } from "@/lib/supabase/server";
import { classSchema, idSchema } from "@/lib/validation/classes";
import { classError, saveClass } from "@/server/classes";
import { handleFormPost } from "@/server/form-post";
import { getSessionContext, homePath } from "@/server/session";

const classList = "/teacher/classes";

function returnPath(form: FormData) {
  const id = idSchema.safeParse(form.get("id"));
  return id.success ? `${classList}/${id.data}` : classList;
}

export function POST(request: NextRequest) {
  // Mô tả 4.000 ký tự tiếng Việt có thể vượt giới hạn mặc định sau khi mã hóa URL.
  return handleFormPost(request, submitClass, returnPath, 65_536);
}

async function submitClass(form: FormData): Promise<FormResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { redirectTo: `/login?next=${encodeURIComponent(returnPath(form))}` };
  if (ctx.accountType !== "teacher" || !ctx.workspace) return { redirectTo: homePath(ctx) };

  const id = idSchema.optional().safeParse(form.get("id") ?? undefined);
  if (!id.success) return { message: "Lớp không hợp lệ." };

  const raw = Object.fromEntries(Object.keys(classSchema.shape).map((key) => [key, str(form, key)]));
  const parsed = classSchema.safeParse(raw);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };

  const result = await saveClass(await createClient(), ctx.workspace.id, parsed.data, id.data);
  if (!result.data) return { message: classError(result.error, "Lớp đã tồn tại."), values: raw };
  return { redirectTo: `${classList}/${result.data.id}` };
}
