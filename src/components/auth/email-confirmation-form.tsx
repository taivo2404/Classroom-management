"use client";

import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuthForm } from "./use-auth-form";

export function EmailConfirmationForm({ email, resent }: { email: string; resent: boolean }) {
  const confirm = useAuthForm("confirm");
  const resend = useAuthForm("resend");
  const errors = confirm.state?.errors?.token;
  const pending = confirm.pending || resend.pending;

  return (
    <div className="flex flex-col gap-3">
      {resent && <p role="status">Nếu tài khoản đang chờ xác nhận, mã mới sẽ có trong hộp thư thử nghiệm.</p>}
      <form action="/auth/forms/confirm" method="post" onSubmit={confirm.submit} className="flex flex-col gap-3">
        <input type="hidden" name="email" value={email} />
        <FormMessage message={confirm.state?.message ?? confirm.state?.errors?.email?.[0]} />
        <Field id="token" label="Mã xác nhận" errors={errors}>
          <Input
            id="token"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            aria-invalid={Boolean(errors)}
            aria-describedby={errors ? "token-error" : undefined}
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {confirm.pending ? "Đang xác nhận…" : "Xác nhận tài khoản"}
        </Button>
      </form>
      <form action="/auth/forms/resend" method="post" onSubmit={resend.submit}>
        <input type="hidden" name="email" value={email} />
        <FormMessage message={resend.state?.message} />
        <Button type="submit" variant="outline" disabled={pending}>
          {resend.pending ? "Đang gửi lại…" : "Gửi lại mã"}
        </Button>
      </form>
    </div>
  );
}
