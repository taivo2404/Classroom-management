import { Suspense } from "react";
import { OrderDetail } from "@/components/commerce/order-detail";

export default function Page({ params }: { params: Promise<{ orderId: string }> }) {
  return <Suspense fallback={<p>Đang tải đơn…</p>}><OrderDetail params={params} teacher={false} /></Suspense>;
}
