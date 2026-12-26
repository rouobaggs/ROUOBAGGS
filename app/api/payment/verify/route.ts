import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { markOrderPaid } from "@/lib/orders";

export const runtime = "nodejs";

// Called by the checkout page as soon as Razorpay's popup reports success.
// The payment signature is checked with HMAC-SHA256 using the key secret, then
// the order is marked paid through the same idempotent helper the webhook uses.

const schema = z.object({
  razorpay_order_id: z.string().min(3).max(120),
  razorpay_payment_id: z.string().min(3).max(120),
  razorpay_signature: z.string().min(16).max(256),
});

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return NextResponse.json({ error: "Payment verification is not configured." }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment response." }, { status: 400 });

  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "hex");
  } catch {
    return NextResponse.json({ error: "Payment could not be verified." }, { status: 400 });
  }
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: "Payment could not be verified." }, { status: 400 });
  }

  const result = await markOrderPaid(orderId, paymentId);
  if (!result.ok) return NextResponse.json({ error: "Order record was not found." }, { status: 404 });
  return NextResponse.json({ verified: true, orderNumber: result.order.orderNumber, alreadyPaid: result.alreadyPaid });
}
