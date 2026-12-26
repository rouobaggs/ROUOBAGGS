import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { findOrder, markOrderPaid, markOrderPaymentFailed, readOrders } from "@/lib/orders";

export const runtime = "nodejs";

// Razorpay server-to-server webhook. The signature is verified against the raw
// request body with RAZORPAY_WEBHOOK_SECRET. Every handler is idempotent and
// shares the same order lock as /api/payment/verify, so a customer returning to
// the site and the webhook arriving at the same moment cannot double-count.

type RazorpayWebhook = {
  event?: string;
  payload?: {
    order?: { entity?: { id?: string; amount?: number; amount_paid?: number } };
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        status?: string;
        error_code?: string;
        error_description?: string;
      };
    };
  };
};

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });

  const signature = request.headers.get("x-razorpay-signature") || "";
  const raw = await request.text();
  const expected = createHmac("sha256", secret).update(raw).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "hex");
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: RazorpayWebhook;
  try {
    event = JSON.parse(raw) as RazorpayWebhook;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const payment = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;
  const orderId = payment?.order_id || orderEntity?.id;

  try {
    if (event.event === "payment.captured" || event.event === "order.paid") {
      if (!orderId) return NextResponse.json({ received: true });
      // Guard against a captured payment that does not match the recorded total.
      if (typeof payment?.amount === "number") {
        const order = findOrder(await readOrders(), orderId);
        if (order && Math.round(order.total * 100) !== payment.amount) {
          console.error("Razorpay amount mismatch for order", order.orderNumber, payment.amount, Math.round(order.total * 100));
          return NextResponse.json({ received: true, mismatch: true });
        }
      }
      await markOrderPaid(orderId, payment?.id || "");
      return NextResponse.json({ received: true });
    }

    if (event.event === "payment.failed") {
      if (!orderId) return NextResponse.json({ received: true });
      await markOrderPaymentFailed(orderId, payment?.error_description || payment?.error_code || "Payment failed");
      return NextResponse.json({ received: true });
    }

    // Any other event (refunds, disputes, etc.) is acknowledged but not acted on.
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook handling failed:", error instanceof Error ? error.message : error);
    // A 500 makes Razorpay retry; the idempotent handlers make that safe.
    return NextResponse.json({ error: "Could not update order." }, { status: 500 });
  }
}
