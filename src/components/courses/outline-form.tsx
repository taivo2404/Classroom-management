"use client";

import { saveOutlineAction } from "@/actions/courses";
import { SaveForm } from "@/components/classes/save-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type Target = Parameters<typeof saveOutlineAction>[1];

export function OutlineForm({ course, target, existing, position = 0, label }: {
  course: string;
  target: Target;
  existing?: { title: string; position: number };
  position?: number;
  label: string;
}) {
  const prefix = (target.id ?? ("section" in target ? target.section : "new")) + "-" + target.kind;
  return <SaveForm action={saveOutlineAction.bind(null, course, target)} label={label}>
    {(state) => <>
      <Field id={prefix + "-title"} label="Tiêu đề" errors={state?.errors?.title}>
        <Input id={prefix + "-title"} name="title" defaultValue={state?.values?.title ?? existing?.title} maxLength={160} required />
      </Field>
      <Field id={prefix + "-position"} label="Thứ tự" errors={state?.errors?.position}>
        <Input id={prefix + "-position"} name="position" type="number" min={0} max={9999999}
          defaultValue={state?.values?.position ?? existing?.position ?? position} required />
      </Field>
    </>}
  </SaveForm>;
}
