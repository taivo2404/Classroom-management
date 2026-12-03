import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/sign-out-button";
import { CreateWorkspaceForm } from "@/components/workspace/create-workspace-form";
import { requireTeacher } from "@/server/session";

export const metadata: Metadata = { title: "Tạo workspace" };

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <p className="text-center text-2xl font-bold tracking-tight text-primary">ClassHub</p>
      <Suspense fallback={<Card className="h-80 animate-pulse" />}>
        <OnboardingContent />
      </Suspense>
    </main>
  );
}

async function OnboardingContent() {
  const ctx = await requireTeacher();
  if (ctx.workspace) redirect("/teacher");
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Xin chào{ctx.fullName ? `, ${ctx.fullName}` : ""}!</CardTitle>
          <CardDescription>
            Đặt tên cho không gian dạy học của bạn. Lớp, khóa học và học sinh sẽ nằm trong đó.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateWorkspaceForm />
        </CardContent>
      </Card>
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </>
  );
}
