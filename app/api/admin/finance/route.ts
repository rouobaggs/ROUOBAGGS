import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readOrders } from "@/lib/admin/data";
import { financeSummary, collectedOf, refundedOf } from "@/lib/admin/finance";
import { logActivity, readSettings, writeSettings } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requirePermission("finance"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const [orders, settings] = await Promise.all([readOrders(), readSettings()]);
  const summary = financeSummary(orders, settings.payments.commissionPercent);

  const transactions = orders
    .map(order => ({
      orderNumber: order.orderNumber,
      gatewayOrderId: order.gatewayOrderId,
      gatewayPaymentId: order.gatewayPaymentId,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      customer: { name: order.customer?.name || "Guest", email: order.customer?.email || "" },
      subtotal: order.subtotal ?? 0,
      shipping: order.shipping ?? 0,
      discount: order.discount ?? 0,
      coupon: order.coupon,
      total: order.total ?? 0,
      collected: collectedOf(order),
      refunded: refundedOf(order),
      refund: order.refund
        ? { status: order.refund.status, amount: order.refund.amount, reason: order.refund.reason, requestedAt: order.refund.requestedAt }
        : undefined,
    }))
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const keyId = process.env.RAZORPAY_KEY_ID || "";
  return NextResponse.json({
    summary: {
      collected: summary.collected,
      refunded: summary.refunded,
      net: summary.net,
      discountGiven: summary.discountGiven,
      commission: summary.commission,
      orders: summary.orders,
      averageOrder: summary.averageOrder,
      pendingRefundValue: summary.pendingRefundValue,
    },
    refundQueue: summary.refundQueue.map(order => ({
      orderNumber: order.orderNumber,
      customer: { name: order.customer?.name || "Guest", email: order.customer?.email || "" },
      total: order.total || 0,
      refund: order.refund,
    })),
    transactions,
    settings: settings.payments,
    gateway: {
      // Only a status is reported. The key itself is never sent to a browser.
      configured: Boolean(keyId && process.env.RAZORPAY_KEY_SECRET),
      mode: keyId.startsWith("rzp_live_") ? "live" : keyId ? "test" : "none",
    },
  });
}

const patchSchema = z.object({
  gatewayEnabled: z.boolean().optional(),
  codEnabled: z.boolean().optional(),
  commissionPercent: z.number().min(0, "Commission cannot be negative.").max(50, "Keep commission at 50% or less.").optional(),
  refundWindowDays: z.number().int().min(0).max(90, "Keep the refund window within 90 days.").optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("finance");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payment settings." }, { status: 400 });
  }
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined));
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

  const current = await readSettings();
  const settings = await writeSettings({
    ...current,
    payments: { ...current.payments, ...patch },
  });
  await logActivity(
    admin.email,
    "Updated payment settings",
    Object.entries(patch)
      .map(([key, value]) => `${key}=${value}`)
      .join(", "),
  );
  return NextResponse.json({ settings: settings.payments });
}
