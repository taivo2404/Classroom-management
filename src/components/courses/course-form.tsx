"use client";

import { saveCourseAction } from "@/actions/courses";
import { SaveForm } from "@/components/classes/save-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const fields = [
  { key: "title", label: "Tên khóa học", max: 160 },
  { key: "category", label: "Phân loại", max: 80 },
  { key: "cover_url", label: "URL ảnh bìa HTTPS", max: 2000 },
  { key: "description", label: "Mô tả", max: 4000, multiline: true },
  { key: "objectives", label: "Mục tiêu", max: 2000, multiline: true },
  { key: "audience", label: "Đối tượng", max: 2000, multiline: true },
] as const;

type Existing = { id: string } & Partial<Record<(typeof fields)[number]["key"], string | null>>;

export function CourseForm({ existing }: { existing?: Existing }) {
  return <SaveForm action={saveCourseAction.bind(null, existing?.id ?? null)} label={existing ? "Lưu thông tin" : "Tạo khóa học"}>
    {(state) => fields.map((field) => {
      const id = "course-" + field.key;
      const value = state?.values?.[field.key] ?? existing?.[field.key] ?? "";
      return <Field key={id} id={id} label={field.label} errors={state?.errors?.[field.key]}>
        {"multiline" in field
          ? <textarea name={field.key} id={id} rows={3} className="rounded-lg border border-border bg-card p-2"
              maxLength={field.max} defaultValue={value} />
          : <Input name={field.key} id={id} maxLength={field.max} defaultValue={value} required={field.key === "title"} />}
      </Field>;
    })}
  </SaveForm>;
}
