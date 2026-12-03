import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSessionContext, homePath } from "@/server/session";

export default function Home() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Đang tải…</p>}>
      <Landing />
    </Suspense>
  );
}

// Đọc phiên là dữ liệu theo request nên phải nằm trong <Suspense> (Cache Components).
async function Landing() {
  const ctx = await getSessionContext();
  redirect(ctx ? homePath(ctx) : "/login");
  return null;
}
