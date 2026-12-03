import "server-only";
import type { Database } from "@/lib/supabase/database.types";
import type { CourseClient } from "./courses";

type Tables = Database["public"]["Tables"];

export async function sellerData(client: CourseClient, workspace: string, course: string) {
  const [offerings, classes, bank] = await Promise.all([
    client.from("course_offerings").select("*").eq("workspace_id", workspace).eq("course_id", course).order("created_at", { ascending: false }),
    client.from("classes").select("id,name,status").eq("workspace_id", workspace).is("deleted_at", null).order("name"),
    client.from("workspace_payment_settings").select("bank_name,account_name,account_number").eq("workspace_id", workspace).maybeSingle(),
  ]);
  if (offerings.error || classes.error || bank.error) throw new Error("Không tải được thông tin mở bán.");
  return { offerings: offerings.data, classes: classes.data, bank: bank.data };
}

export function saveBank(client: CourseClient, workspace: string, bank: Tables["workspace_payment_settings"]["Update"]) {
  return client.from("workspace_payment_settings").upsert({ workspace_id: workspace, ...bank }, { onConflict: "workspace_id" });
}

export function saveOffering(client: CourseClient, workspace: string, course: string, id: string | null,
  fields: Tables["course_offerings"]["Insert"]) {
  const { class_id, kind, workspace_id, course_id, ...details } = fields;
  const table = client.from("course_offerings");
  return (id ? table.update(details).eq("workspace_id", workspace).eq("course_id", course).eq("id", id)
    : table.insert({ workspace_id, course_id, kind, class_id, ...details })).select("id").maybeSingle();
}

export async function catalog(client: CourseClient, course?: string) {
  const courses = client.from("courses").select("id,title,description,category").is("deleted_at", null).eq("status", "published");
  const offerings = client.from("course_offerings").select("id,course_id,title,price_vnd,access_days,kind")
    .eq("status", "on_sale").or("sale_starts_at.is.null,sale_starts_at.lte." + new Date().toISOString())
    .or("sale_ends_at.is.null,sale_ends_at.gt." + new Date().toISOString());
  if (course) {
    courses.eq("id", course);
    offerings.eq("course_id", course);
  }
  const [visible, offers] = await Promise.all([courses.order("title").limit(100), offerings.order("price_vnd").limit(300)]);
  if (visible.error || offers.error) throw new Error("Không tải được danh mục.");
  return { courses: visible.data.filter((item) => offers.data.some((offer) => offer.course_id === item.id)), offerings: offers.data };
}

export async function getOrders(client: CourseClient, workspace?: string, order?: string) {
  const expiry = await client.rpc("expire_visible_orders");
  if (expiry.error) throw new Error("Không cập nhật được trạng thái đơn quá hạn.");
  const query = client.from("orders").select("*").order("created_at", { ascending: false }).limit(100);
  if (workspace) query.eq("workspace_id", workspace);
  if (order) query.eq("id", order);
  const result = await query;
  if (result.error) throw new Error("Không tải được đơn hàng.");
  return result.data;
}

export async function orderDetails(client: CourseClient, id: string) {
  const [payments, refunds, bank] = await Promise.all([
    client.from("payments").select("id,amount_vnd,status,bank_ref,proof_url").eq("order_id", id),
    client.from("refunds").select("id,amount_vnd,reason").eq("order_id", id),
    client.rpc("get_order_bank", { p_order_id: id }),
  ]);
  if (payments.error || refunds.error || bank.error) throw new Error("Không tải được thanh toán.");
  return { payments: payments.data, refunds: refunds.data, bank: bank.data[0] };
}
