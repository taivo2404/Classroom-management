import * as z from "zod";
import { idSchema } from "./classes";

export const amount = z.string().regex(/^[1-9]\d{0,11}$/).transform(Number);
export const optionalDays = z.string().regex(/^(?:[1-9]\d{0,3})?$/).transform((value) => value ? Number(value) : null);
export const bankSchema = z.object({
  bank_name: z.string().trim().min(1).max(120),
  account_name: z.string().trim().min(1).max(120),
  account_number: z.string().trim().regex(/^\d{4,30}$/),
});
export const offeringSchema = z.object({
  title: z.string().trim().min(1).max(160), price_vnd: amount, access_days: optionalDays,
  status: z.enum(["draft", "on_sale", "closed"]),
  class_id: z.union([z.literal(""), idSchema]).transform((value) => value || null),
});
export function commerceError(code?: string) {
  const messages: Record<string, string> = {
    CLASS_FULL: "Lớp đã đủ sĩ số.", COURSE_NOT_AVAILABLE: "Gói này hiện không mở bán.",
    ORDER_EXPIRED: "Đơn đã hết hạn chuyển khoản.",
    ALREADY_ENROLLED: "Bạn đã có quyền học từ gói này.", ORDER_NOT_PAYABLE: "Đơn không còn nhận báo cáo thanh toán.",
    REFUND_EXCEEDS_PAID: "Số tiền hoàn vượt quá số tiền đã nhận.",
  };
  return messages[code ?? ""] ?? "Không thể cập nhật. Hãy kiểm tra lại trạng thái, số tiền và mã giao dịch.";
}
export const orderLabels = {
  pending_payment: "Chờ chuyển khoản", awaiting_verification: "Chờ xác nhận", needs_review: "Cần đối soát",
  confirmed: "Đã xác nhận", rejected: "Đã từ chối", cancelled: "Đã hủy",
  partially_refunded: "Hoàn một phần", refunded: "Đã hoàn tiền",
};
export const vnd = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
