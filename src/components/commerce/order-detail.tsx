import Link from "next/link";
import { notFound } from "next/navigation";
import { studentOrderAction } from "@/actions/commerce";
import { SaveForm } from "@/components/classes/save-form";
import { TeacherForm } from "@/components/classes/teacher-form";
import { Input } from "@/components/ui/input";
import { classDate } from "@/lib/class-display";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { orderLabels, vnd } from "@/lib/validation/commerce";
import { getOrders, orderDetails } from "@/server/commerce";
import { requireStudent, requireTeacherWorkspace } from "@/server/session";

export async function OrderDetail({ params, teacher }: { params: Promise<{ orderId: string }>; teacher: boolean }) {
  const workspace = teacher ? (await requireTeacherWorkspace()).id : undefined;
  if (!teacher) await requireStudent();
  const { orderId } = await params;
  if (!idSchema.safeParse(orderId).success) notFound();
  const client = await createClient();
  const [order] = await getOrders(client, workspace, orderId);
  if (!order) notFound();
  const { payments, refunds, bank } = await orderDetails(client, orderId);
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-5 px-4 py-8">
    <Link href={teacher ? "/teacher/orders" : "/student/orders"} className="text-primary hover:underline">Danh sách đơn</Link>
    <h1 className="text-2xl font-semibold">Đơn {order.transfer_code}</h1>
    <p>{orderLabels[order.status]} · {vnd(order.price_vnd)}</p>
    {order.status === "pending_payment" && <>
      {bank && <section className="grid gap-2 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Thông tin chuyển khoản</h2>
        <p>{bank.bank_name} · {bank.account_number} · {bank.account_name}</p>
        <p>Nội dung <strong>{order.transfer_code}</strong></p>
        {order.expires_at && <p>Hạn {classDate.format(new Date(order.expires_at))}</p>}
      </section>}
      {teacher
        ? <TeacherForm operation="order" fields={{ order: orderId, command: "pay" }} label="Ghi nhận chuyển khoản">
            <PaymentFields price={order.price_vnd} />
          </TeacherForm>
        : <SaveForm action={studentOrderAction.bind(null, orderId, "pay")} label="Báo đã chuyển khoản">
            <PaymentFields price={order.price_vnd} />
          </SaveForm>}
      {!teacher && <SaveForm action={studentOrderAction.bind(null, orderId, "cancel")} label="Hủy đơn" />}
    </>}
    {payments.length > 0 && <section>
      <h2 className="font-semibold">Khoản chuyển đã ghi nhận</h2>
      <ul>{payments.map((item) => <li key={item.id}>{vnd(item.amount_vnd)}{item.bank_ref && " · " + item.bank_ref} · {item.status === "matched" ? "Khớp số tiền" : item.status === "mismatch" ? "Chênh lệch" : "Đã ghi nhận"}</li>)}</ul>
    </section>}
    {refunds.length > 0 && <section>
      <h2 className="font-semibold">Hoàn tiền đã ghi nhận</h2>
      <ul>{refunds.map((item) => <li key={item.id}>{vnd(item.amount_vnd)}{item.reason && " · " + item.reason}</li>)}</ul>
    </section>}
    {teacher && (order.status === "awaiting_verification" || order.status === "needs_review") && <div className="grid gap-4 sm:grid-cols-2">
      <TeacherForm operation="order" fields={{ order: orderId, command: "confirm" }} label="Xác nhận đơn">
        <label className="grid gap-1">Ghi chú đối soát<Input name="reason" maxLength={500} /></label>
      </TeacherForm>
      <TeacherForm operation="order" fields={{ order: orderId, command: "reject" }} label="Từ chối đơn">
        <label className="grid gap-1">Lý do<Input name="reason" maxLength={500} required /></label>
      </TeacherForm>
    </div>}
    {teacher && (order.status === "confirmed" || order.status === "partially_refunded") && <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">Ghi nhận hoàn tiền</h2>
      <p className="text-sm text-muted">Chuyển khoản hoàn tiền bên ngoài rồi ghi nhận tại đây.</p>
      <TeacherForm operation="order" fields={{ order: orderId, command: "refund" }} label="Ghi nhận hoàn tiền">
        <label className="grid gap-1">Số tiền hoàn (đồng)<Input name="amount" type="number" min={1} required /></label>
        <label className="grid gap-1">Lý do<Input name="reason" maxLength={500} required /></label>
        <label className="flex gap-2"><input type="checkbox" name="revoke" />Thu hồi quyền nếu hoàn một phần</label>
        <label className="flex gap-2"><input type="checkbox" name="remove_member" defaultChecked />Đưa học sinh ra khỏi lớp nếu quyền theo gói bị thu hồi</label>
      </TeacherForm>
    </section>}
  </main>;
}

function PaymentFields({ price }: { price: number }) {
  return <>
    <label className="grid gap-1">Số tiền đã chuyển (đồng)<Input type="number" min={1} name="amount" defaultValue={price} required /></label>
    <label className="grid gap-1">Mã giao dịch<Input name="bank_ref" maxLength={160} /></label>
  </>;
}
