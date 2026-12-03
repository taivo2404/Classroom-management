import Link from "next/link";
import { classDate } from "@/lib/class-display";
import { orderLabels, vnd } from "@/lib/validation/commerce";
import type { getOrders } from "@/server/commerce";

export function OrderList({ orders, base }: { orders: Awaited<ReturnType<typeof getOrders>>; base: string }) {
  if (!orders.length) return <p className="text-sm text-muted">Chưa có đơn hàng.</p>;
  return <ul className="grid gap-3">{orders.map((order) => <li key={order.id} className="rounded-xl border border-border bg-card p-4">
    <Link href={base + "/" + order.id} className="font-semibold text-primary hover:underline">{order.transfer_code}</Link>
    <p>{vnd(order.price_vnd)} · {orderLabels[order.status]}</p>
    <p className="text-sm text-muted">{classDate.format(new Date(order.created_at))}</p>
  </li>)}</ul>;
}
