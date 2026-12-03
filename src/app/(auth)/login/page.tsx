import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@/lib/routing";
import { getSessionContext, homePath } from "@/server/session";

export const metadata: Metadata = { title: "Đăng nhập" };

const NOTICES: Record<string, string> = {
  callback: "Liên kết xác nhận không hợp lệ hoặc đã hết hạn. Hãy đăng nhập hoặc đăng ký lại.",
};

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<Card className="h-80 animate-pulse" />}>
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const ctx = await getSessionContext();
  if (ctx) redirect(homePath(ctx));

  const next = typeof sp.next === "string" ? safeNextPath(sp.next, "") || undefined : undefined;
  const notice = typeof sp.error === "string" ? NOTICES[sp.error] : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Đăng nhập</CardTitle>
        <CardDescription>Chào mừng bạn quay lại ClassHub.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm next={next} notice={notice} />
      </CardContent>
    </Card>
  );
}
