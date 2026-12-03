import * as z from "zod";
import { studentSchema } from "@/lib/validation/classes";

export const rowsSchema = z.array(z.object({
  row_number: z.number().int().min(1).max(1048576),
  full_name: z.string().max(1000), email: z.string().max(1000), phone: z.string().max(1000), student_code: z.string().max(1000),
})).min(1).max(200);

export type ImportRows = z.input<typeof rowsSchema>;

export function validateImport(rows: ImportRows, existing: { email: string | null; student_code: string | null }[] = []) {
  const emails = new Set(existing.flatMap((row) => row.email ? [row.email.trim().toLowerCase()] : []));
  const codes = new Set(existing.flatMap((row) => row.student_code ? [row.student_code] : []));
  return rows.map((row) => {
    const parsed = studentSchema.safeParse(row);
    if (!parsed.success || (parsed.data.email?.length ?? 0) > 254) {
      return { row_number: row.row_number, row, error: "Kiểm tra họ tên, email và độ dài các cột." } as const;
    }
    const { email, student_code } = parsed.data;
    if ((email && emails.has(email.toLowerCase())) || (student_code && codes.has(student_code))) {
      return { row_number: row.row_number, row, error: "Trùng email hoặc mã học sinh." } as const;
    }
    if (email) emails.add(email.toLowerCase());
    if (student_code) codes.add(student_code);
    return { row_number: row.row_number, row, data: { row_number: row.row_number, ...parsed.data } } as const;
  });
}
