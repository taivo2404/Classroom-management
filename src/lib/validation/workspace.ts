import * as z from "zod";
import { RESERVED_SLUGS, SLUG_MAX, SLUG_MIN, SLUG_PATTERN } from "@/lib/slug";

export const CreateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Tên cần ít nhất 2 ký tự." })
    .max(80, { error: "Tên tối đa 80 ký tự." }),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(SLUG_MIN, { error: `Địa chỉ cần ít nhất ${SLUG_MIN} ký tự.` })
    .max(SLUG_MAX, { error: `Địa chỉ tối đa ${SLUG_MAX} ký tự.` })
    .regex(SLUG_PATTERN, {
      error: "Chỉ dùng chữ thường không dấu, chữ số và dấu gạch ngang giữa các từ.",
    })
    .refine((s) => !RESERVED_SLUGS.has(s), { error: "Địa chỉ này được hệ thống giữ lại." }),
});
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceSchema>;
