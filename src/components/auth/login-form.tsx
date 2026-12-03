"use client";

import Link from "next/link";
import { usePostForm } from "@/components/use-post-form";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const { state, submit, pending } = usePostForm();
  const err = state?.errors ?? {};

  return (
    <form action="/auth/forms/login" method="post" onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state?.message ?? notice} />
      {next && <input type="hidden" name="next" value={next} />}

      <Field id="email" label="Email" errors={err.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={state?.values?.email}
          aria-invalid={Boolean(err.email)}
          aria-describedby={err.email ? "email-error" : undefined}
          required
        />
      </Field>

      <Field id="password" label="Mật khẩu" errors={err.password}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(err.password)}
          aria-describedby={err.password ? "password-error" : undefined}
          required
        />
      </Field>

      <Button type="submit" disabled={pending} size="lg">
        {pending ? "Đang đăng nhập…" : "Đăng nhập"}
      </Button>

      <p className="text-center text-sm text-muted">
        Chưa có tài khoản?{" "}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Đăng ký
        </Link>
      </p>
    </form>
  );
}
