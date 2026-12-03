"use client";

import { useState, type SubmitEvent } from "react";
import type { FormState } from "@/actions/form-state";
import { safeNextPath } from "@/lib/routing";

export function useAuthForm(operation: "signup" | "login" | "confirm" | "resend") {
  const [state, setState] = useState<FormState>();
  const [pending, setPending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (typeof value === "string") fields.append(name, value);
    }
    setPending(true);
    try {
      const response = await fetch(`/auth/forms/${operation}`, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: fields,
      });
      const result = await response.json();
      if (response.ok && typeof result.redirectTo === "string") {
        window.location.assign(safeNextPath(result.redirectTo));
        return;
      }
      setState(result);
      const password = form.querySelector<HTMLInputElement>('input[name="password"]');
      if (password) password.value = "";
    } catch {
      setState({ message: "Không gửi được biểu mẫu. Hãy thử lại." });
    } finally {
      setPending(false);
    }
  }
  return { state, submit, pending };
}
