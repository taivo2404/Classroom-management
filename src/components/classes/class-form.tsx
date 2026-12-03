"use client";

import { saveClassAction } from "@/actions/classes";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SaveForm } from "./save-form";

type ClassValues = { id: string; name: string; description: string | null; capacity: number | null; join_mode: string };

export function ClassForm({ existing }: { existing?: ClassValues }) {
  return (
    <SaveForm action={saveClassAction.bind(null, existing?.id ?? null)} label={existing ? "Lưu thông tin lớp" : "Tạo lớp"}>
      {(state) => (
        <>
          <Field id="name" label="Tên lớp" errors={state?.errors?.name}>
            <Input id="name" name="name" required maxLength={160} defaultValue={state?.values?.name ?? existing?.name} />
          </Field>
          <Field id="description" label="Mô tả" errors={state?.errors?.description}>
            <textarea id="description" name="description" rows={3} maxLength={4000} className="w-full rounded-lg border border-border bg-card p-2"
              defaultValue={state?.values?.description ?? existing?.description ?? ""} />
          </Field>
          <Field id="capacity" label="Sĩ số tối đa" hint="Để trống nếu không giới hạn." errors={state?.errors?.capacity}>
            <Input id="capacity" name="capacity" type="number" min={1} max={2147483647}
              defaultValue={state?.values?.capacity ?? existing?.capacity ?? ""} />
          </Field>
          <Field id="join_mode" label="Cách tham gia" errors={state?.errors?.join_mode}>
            <select id="join_mode" name="join_mode" className="h-10 rounded-lg border border-border bg-card px-2"
              defaultValue={state?.values?.join_mode ?? existing?.join_mode ?? "approval"}>
              <option value="approval">Giáo viên duyệt</option>
              <option value="auto">Tự động</option>
            </select>
          </Field>
        </>
      )}
    </SaveForm>
  );
}
