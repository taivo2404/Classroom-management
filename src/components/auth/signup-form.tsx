"use client";

import Link from "next/link";
import { usePostForm } from "@/components/use-post-form";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const ROLES = [
  { value: "teacher", title: "Giáo viên", desc: "Tôi dạy học: tạo lớp, đăng khóa học và quản lý học sinh." },
  { value: "student", title: "Học sinh", desc: "Tôi tham gia lớp và học các khóa học." },
] as const;

export function SignupForm() {
  const { state, submit, pending } = usePostForm();
  const err = state?.errors ?? {};
  const val = state?.values ?? {};

  return (
    <form action="/auth/forms/signup" method="post" onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state?.message} />

      <fieldset className="flex flex-col gap-2" aria-describedby="role-error">
        <legend className="mb-1.5 text-sm font-medium">Bạn là ai?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ROLES.map((r) => (
            <label
              key={r.value}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-xl border border-border p-3 text-sm",
                "has-[:checked]:border-primary has-[:checked]:bg-accent",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
              )}
            >
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="accountType"
                  value={r.value}
                  defaultChecked={val.accountType === r.value}
                  required
                  className="accent-[var(--primary)]"
                />
                {r.title}
              </span>
              <span className="text-xs text-muted">{r.desc}</span>
            </label>
          ))}
        </div>
        {err.accountType?.map((e) => (
          <p key={e} id="role-error" role="alert" className="text-xs text-danger">
            {e}
          </p>
        ))}
      </fieldset>

      <Field id="fullName" label="Họ và tên" errors={err.fullName}>
        <Input
          id="fullName"
          name="fullName"
          autoComplete="name"
          defaultValue={val.fullName}
          aria-invalid={Boolean(err.fullName)}
          aria-describedby={err.fullName ? "fullName-error" : undefined}
          required
        />
      </Field>

      <Field id="email" label="Email" errors={err.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={val.email}
          aria-invalid={Boolean(err.email)}
          aria-describedby={err.email ? "email-error" : undefined}
          required
        />
      </Field>

      <Field
        id="password"
        label="Mật khẩu"
        errors={err.password}
        hint="Ít nhất 8 ký tự, gồm chữ cái và chữ số."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(err.password)}
          aria-describedby={err.password ? "password-error" : "password-hint"}
          required
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="roleLockedAck"
            className="mt-0.5 accent-[var(--primary)]"
            aria-describedby={err.roleLockedAck ? "ack-error" : undefined}
            required
          />
          <span>Tôi hiểu vai trò này không thể thay đổi sau khi tạo tài khoản.</span>
        </label>
        {err.roleLockedAck?.map((e) => (
          <p key={e} id="ack-error" role="alert" className="text-xs text-danger">
            {e}
          </p>
        ))}
      </div>

      <Button type="submit" disabled={pending} size="lg">
        {pending ? "Đang tạo tài khoản…" : "Tạo tài khoản"}
      </Button>

      <p className="text-center text-sm text-muted">
        Đã có tài khoản?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
