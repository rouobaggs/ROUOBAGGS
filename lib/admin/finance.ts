import type { OrderRow } from "@/lib/admin/data";

// One definition of money collected, refunded and net revenue. The dashboard and
// the finance module both call this, so their totals can never disagree.
//
// An order marked REFUNDED still represents money that was collected; the refund
// is subtracted separately. Counting it as "not paid" *and* subtracting the
// refund would remove the same rupees twice.

export const collectedOf = (order: OrderRow): number =>
  order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED" ? order.total || 0 : 0;

export const refundedOf = (order: OrderRow): number => {
  if (order.refund?.status === "COMPLETED") return Math.min(order.refund.amount, order.total || order.refund.amount);
  // A status changed by hand to Refunded without a refund record still means the
  // whole order came back.
  if (order.paymentStatus === "REFUNDED") return order.total || 0;
  return 0;
};

export const discountOf = (order: OrderRow): number => Math.max(0, order.discount || 0);

export function financeSummary(orders: OrderRow[], commissionPercent: number) {
  const collected = orders.reduce((sum, order) => sum + collectedOf(order), 0);
  const refunded = orders.reduce((sum, order) => sum + refundedOf(order), 0);
  const net = Math.max(0, collected - refunded);
  const collectedOrders = orders.filter(order => collectedOf(order) > 0);
  const discountGiven = orders.reduce((sum, order) => sum + discountOf(order), 0);

  const refundQueue = orders
    .filter(order => order.refund && (order.refund.status === "REQUESTED" || order.refund.status === "APPROVED"))
    .sort((a, b) => new Date(b.refund!.requestedAt).getTime() - new Date(a.refund!.requestedAt).getTime());

  return {
    collected,
    refunded,
    net,
    discountGiven,
    commission: Math.round((net * commissionPercent) / 100),
    orders: collectedOrders.length,
    averageOrder: collectedOrders.length ? Math.round(collected / collectedOrders.length) : 0,
    refundQueue,
    pendingRefundValue: refundQueue.reduce((sum, order) => sum + (order.refund?.amount || 0), 0),
  };
}
