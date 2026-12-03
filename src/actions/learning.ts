"use server";

import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { requireStudent } from "@/server/session";

const watch = z.object({
  lesson: idSchema, asset: idSchema, start: z.number().int().min(0).max(2147483647),
  end: z.number().int().min(1).max(2147483647),
}).refine(({ start, end }) => end > start && end - start <= 900);

export async function reportWatch(input: z.input<typeof watch>) {
  await requireStudent();
  const result = watch.safeParse(input);
  if (!result.success) return false;
  const { lesson, asset, start, end } = result.data;
  const response = await (await createClient()).rpc("record_watch_segment", {
    p_lesson_id: lesson, p_asset_id: asset, p_start_sec: start, p_end_sec: end,
  });
  const data = response.data;
  return !response.error && typeof data === "object" && data !== null && !Array.isArray(data) && data.ok === true;
}
