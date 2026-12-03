import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignupForm } from "@/components/auth/signup-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSessionContext, homePath } from "@/server/session";

export const metadata: Metadata = { title: "Đăng ký" };

export default function SignupPage() {
  return (
    <Suspense fallback={<Card className="h-[34rem] animate-pulse" />}>
      <SignupContent />
    </Suspense>
  );
}

async function SignupContent() {
  const ctx = await getSessionContext();
  if (ctx) redirect(homePath(ctx));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tạo tài khoản</CardTitle>
        <CardDescription>Chọn đúng vai trò: bạn sẽ không đổi được sau này.</CardDescription>
      </CardHeader>
      <CardContent>
        <SignupForm />
      </CardContent>
    </Card>
  );
}
