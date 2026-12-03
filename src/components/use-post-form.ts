"use client";

import { useState, type SubmitEvent } from "react";
import type { FormState } from "@/actions/form-state";
import { safeNextPath } from "@/lib/routing";

export function usePostForm() {
  const [state, setState] = useState<FormState>();
  const [pending, setPending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    let body: FormData | URLSearchParams = formData;
    if (form.enctype !== "multipart/form-data") {
      const fields = new URLSearchParams();
      for (const [name, value] of formData) {
        if (typeof value === "string") fields.append(name, value);
      }
      body = fields;
    }
    setPending(true);
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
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
