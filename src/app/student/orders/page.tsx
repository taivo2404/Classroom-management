import Link from "next/link";
import { Suspense } from "react";
import { OrderList } from "@/components/commerce/order-list";
import { createClient } from "@/lib/supabase/server";
import { getOrders } from "@/server/commerce";
import { requireStudent } from "@/server/session";

export default function Page() {
  return <Suspense fallback={<p>Đang tải đơn…</p>}><Orders /></Suspense>;
}
async function Orders() {
  await requireStudent();
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/student" className="text-primary hover:underline">Trang học sinh</Link>
    <h1 className="text-2xl font-semibold">Đơn của tôi</h1>
    <OrderList orders={await getOrders(await createClient())} base="/student/orders" />
  </main>;
}
