"use client";

import { useActionState, useState } from "react";
import { createWorkspaceAction } from "@/actions/workspace";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { slugify } from "@/lib/slug";

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspaceAction, undefined);
  const err = state?.errors ?? {};
  const [name, setName] = useState(state?.values?.name ?? "");
  const [slug, setSlug] = useState(state?.values?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(state?.values?.slug));

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state?.message} />

      <Field id="name" label="Tên lớp học / thương hiệu của bạn" errors={err.name} hint="Ví dụ: Toán cô Lan">
        <Input
          id="name"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
          aria-invalid={Boolean(err.name)}
          aria-describedby={err.name ? "name-error" : "name-hint"}
          required
        />
      </Field>

      <Field
        id="slug"
        label="Địa chỉ"
        errors={err.slug}
        hint="Chữ thường không dấu, số và dấu gạch ngang. Tự gợi ý từ tên, bạn có thể sửa."
      >
        <Input
          id="slug"
          name="slug"
          value={slug}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value);
          }}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(err.slug)}
          aria-describedby={err.slug ? "slug-error" : "slug-hint"}
          required
        />
      </Field>

      <Button type="submit" disabled={pending} size="lg">
        {pending ? "Đang tạo…" : "Tạo workspace"}
      </Button>
    </form>
  );
}
