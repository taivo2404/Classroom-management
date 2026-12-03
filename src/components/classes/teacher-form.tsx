"use client";

import type { ReactNode } from "react";
import type { FormState } from "@/actions/form-state";
import { usePostForm } from "@/components/use-post-form";
import type { TeacherFormOperation } from "@/server/teacher-forms";
import { SaveFields } from "./save-form";

export function TeacherForm({ operation, fields, label, children }: {
  operation: TeacherFormOperation;
  fields?: Record<string, string | boolean | null | undefined>;
  label: string;
  children?: ReactNode | ((state: FormState) => ReactNode);
}) {
  const { state, submit, pending } = usePostForm();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value !== null && value !== undefined) params.set(key, String(value));
  }
  const action = "/forms/teacher/" + operation + (params.size ? "?" + params.toString() : "");
  return <form
    action={action}
    method="post"
    encType={operation === "upload-media" ? "multipart/form-data" : undefined}
    onSubmit={submit}
    className="grid gap-3"
  >
    <SaveFields state={state} pending={pending} label={label}>{children}</SaveFields>
  </form>;
}
