"use client";

import { usePostForm } from "@/components/use-post-form";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type ClassValues = { id: string; name: string; description: string | null; capacity: number | null; join_mode: string };

export function ClassForm({ existing }: { existing?: ClassValues }) {
  const { state, submit, pending } = usePostForm();
  return (
    <form action="/forms/class" method="post" onSubmit={submit} className="grid gap-3">
      <FormMessage message={state?.message} />
      <fieldset disabled={pending} className="grid min-w-0 gap-3">
        {existing && <input type="hidden" name="id" value={existing.id} />}
        <Field id="name" label="Tên lớp" errors={state?.errors?.name}>
          <Input id="name" name="name" required maxLength={160} defaultValue={existing?.name} />
        </Field>
        <Field id="description" label="Mô tả" errors={state?.errors?.description}>
          <textarea id="description" name="description" rows={3} maxLength={4000} className="w-full rounded-lg border border-border bg-card p-2"
            defaultValue={existing?.description ?? ""} />
        </Field>
        <Field id="capacity" label="Sĩ số tối đa" hint="Để trống nếu không giới hạn." errors={state?.errors?.capacity}>
          <Input id="capacity" name="capacity" type="number" min={1} max={2147483647}
            defaultValue={existing?.capacity ?? ""} />
        </Field>
        <Field id="join_mode" label="Cách tham gia" errors={state?.errors?.join_mode}>
          <select id="join_mode" name="join_mode" className="h-10 rounded-lg border border-border bg-card px-2"
            defaultValue={existing?.join_mode ?? "approval"}>
            <option value="approval">Giáo viên duyệt</option>
            <option value="auto">Tự động</option>
          </select>
        </Field>
        <Button type="submit" className="justify-self-start">
          {pending ? "Đang lưu…" : existing ? "Lưu thông tin lớp" : "Tạo lớp"}
        </Button>
      </fieldset>
    </form>
  );
}
