import * as z from "zod";

export const publication = z.enum(["draft", "published", "hidden"]);
export const transitions = { draft: ["published"], published: ["hidden"], hidden: ["published"] } as const;
export const publicationLabels = { draft: "Bản nháp", published: "Đã xuất bản", hidden: "Đã ẩn" };

const title = z.string().trim().min(1, "Nhập tiêu đề.").max(160);
const optional = (limit: number) => z.string().trim().max(limit).transform((value) => value || null);

export const courseSchema = z.object({
  title, category: optional(80), description: optional(4000),
  objectives: optional(2000), audience: optional(2000),
  cover_url: z.string().trim().max(2000).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Nhập URL ảnh HTTPS hợp lệ.").transform((value) => value || null),
});

export const outlineSchema = z.object({
  title,
  position: z.string().regex(/^\d{1,7}$/, "Nhập thứ tự từ 0 đến 9.999.999.").transform(Number),
});

export const uploadTypes = {
  "video/mp4": "video", "video/webm": "video", "application/pdf": "pdf",
} as const;
