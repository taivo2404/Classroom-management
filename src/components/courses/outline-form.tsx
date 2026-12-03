"use client";

import { TeacherForm } from "@/components/classes/teacher-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import type { OutlineTarget } from "@/server/teacher-courses-forms";

export function OutlineForm({ course, target, existing, position = 0, label }: {
  course: string;
  target: OutlineTarget;
  existing?: { title: string; position: number };
  position?: number;
  label: string;
}) {
  const prefix = (target.id ?? ("section" in target ? target.section : "new")) + "-" + target.kind;
  return <TeacherForm operation="save-outline"
    fields={{ course, kind: target.kind, target: target.id, section: "section" in target ? target.section : undefined }} label={label}>
    {(state) => <>
      <Field id={prefix + "-title"} label="Tiêu đề" errors={state?.errors?.title}>
        <Input id={prefix + "-title"} name="title" defaultValue={state?.values?.title ?? existing?.title} maxLength={160} required />
      </Field>
      <Field id={prefix + "-position"} label="Thứ tự" errors={state?.errors?.position}>
        <Input id={prefix + "-position"} name="position" type="number" min={0} max={9999999}
          defaultValue={state?.values?.position ?? existing?.position ?? position} required />
      </Field>
    </>}
  </TeacherForm>;
}
