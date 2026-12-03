"use client";

import { createStudentAction } from "@/actions/classes";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SaveForm } from "./save-form";

const fields = [
  { name: "full_name", label: "Họ tên", maxLength: 160, required: true },
  { name: "student_code", label: "Mã học sinh", maxLength: 80 },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Số điện thoại", type: "tel", maxLength: 40 },
];

export function StudentForm({ classId }: { classId: string }) {
  return (
    <SaveForm action={createStudentAction.bind(null, classId)} label="Tạo hồ sơ">
      {(state) => fields.map(({ name, label, ...props }) => (
        <Field key={name} id={name} label={label} errors={state?.errors?.[name]}>
          <Input id={name} name={name} defaultValue={state?.values?.[name] ?? ""} {...props} />
        </Field>
      ))}
    </SaveForm>
  );
}
