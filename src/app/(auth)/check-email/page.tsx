import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Kiểm tra email" };

export default function CheckEmailPage(props: PageProps<"/check-email">) {
  return (
    <Suspense fallback={<Card className="h-48 animate-pulse" />}>
      <CheckEmailContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function CheckEmailContent({
  searchParams,
}: {
  searchParams: PageProps<"/check-email">["searchParams"];
}) {
  const sp = await searchParams;
  const email = typeof sp.email === "string" ? sp.email : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Kiểm tra email của bạn</CardTitle>
        <CardDescription>
          {email ? (
            <>
              Nếu <strong>{email}</strong> chưa có tài khoản, chúng tôi đã gửi liên kết xác nhận tới đó.
            </>
          ) : (
            "Chúng tôi đã gửi liên kết xác nhận tới email của bạn."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm text-muted">
        <p>Mở email và bấm liên kết để kích hoạt tài khoản. Kiểm tra cả thư mục thư rác.</p>
        <p>
          Không nhận được email? Có thể bạn đã có tài khoản:{" "}
          <Link href="/login" className="font-medium text-primary hover:underline">
            thử đăng nhập
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  );
}
