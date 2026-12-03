"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/actions/form-state";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";

export type SaveAction = (state: FormState, form: FormData) => Promise<FormState>;

export function SaveForm({ action, label, children }: {
  action: SaveAction;
  label: string;
  children?: ReactNode | ((state: FormState) => ReactNode);
}) {
  const [state, submit, pending] = useActionState(action, undefined);
  return (
    <form action={submit} className="grid gap-3">
      <SaveFields state={state} pending={pending} label={label}>{children}</SaveFields>
    </form>
  );
}

export function SaveFields({ state, pending, label, children }: {
  state: FormState;
  pending: boolean;
  label: string;
  children?: ReactNode | ((state: FormState) => ReactNode);
}) {
  return <>
    <FormMessage message={state?.message} />
    <fieldset disabled={pending} className="grid min-w-0 gap-3">
      {typeof children === "function" ? children(state) : children}
      <Button type="submit" className="justify-self-start">{pending ? "Đang lưu…" : label}</Button>
    </fieldset>
  </>;
}
