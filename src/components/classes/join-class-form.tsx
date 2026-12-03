"use client";

import { Input } from "@/components/ui/input";
import { usePostForm } from "@/components/use-post-form";
import { SaveFields } from "./save-form";

export function JoinClassForm() {
  const { state, submit, pending } = usePostForm();

  return <form action="/forms/join-class" method="post" onSubmit={submit} className="grid gap-3">
    <SaveFields state={state} pending={pending} label="Tham gia">
      <label className="grid gap-1">Mã lớp<Input name="code" maxLength={8} autoComplete="off" required /></label>
    </SaveFields>
  </form>;
}
