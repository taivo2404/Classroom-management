import Link from "next/link";
import { Suspense } from "react";
import { OrderList } from "@/components/commerce/order-list";
import { createClient } from "@/lib/supabase/server";
import { getOrders } from "@/server/commerce";
import { requireTeacherWorkspace } from "@/server/session";

export default function Page() {
  return <Suspense fallback={<p>Đang tải đơn…</p>}><Orders /></Suspense>;
}
async function Orders() {
  const { id } = await requireTeacherWorkspace();
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <Link href="/teacher" className="text-primary hover:underline">Trang giáo viên</Link>
    <h1 className="text-2xl font-semibold">Đơn và thanh toán</h1>
    <OrderList orders={await getOrders(await createClient(), id)} base="/teacher/orders" />
  </main>;
}
