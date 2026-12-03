export type FormState =
  | {
      /** Lỗi theo từng ô, từ Zod. */
      errors?: Record<string, string[] | undefined>;
      /** Lỗi chung của biểu mẫu. */
      message?: string;
      /** Giá trị đã nhập (không bao giờ chứa mật khẩu) để điền lại sau khi lỗi. */
      values?: Record<string, string>;
    }
  | undefined;

export type FormResult = NonNullable<FormState> | { redirectTo: string };

export function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}
