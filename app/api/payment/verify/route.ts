import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { decrementStock } from "@/lib/inventory";
import { normalizeCode, readCoupons, writeCoupons } from "@/lib/admin/store";
import { withLock } from "@/lib/server-store";

export const runtime = "nodejs";

const schema = z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() });

type StoredOrder = {
  gatewayOrderId: string;
  orderNumber: string;
  paymentStatus: string;
  status: string;
  paymentId?: string;
  coupon?: string;
  items?: { productId: number; quantity: number; colour?: string }[];
};

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return NextResponse.json({ error: "Payment verification is not configured." }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment response." }, { status: 400 });
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "hex"); } catch { return NextResponse.json({ error: "Payment could not be verified." }, { status: 400 }); }
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return NextResponse.json({ error: "Payment could not be verified." }, { status: 400 });
  const file = path.join(process.cwd(), "data", "orders.json");
  let orders: StoredOrder[];
  try { orders = JSON.parse(await fs.readFile(file, "utf8")); } catch { return NextResponse.json({ error: "Order record was not found." }, { status: 404 }); }
  const order = orders.find(item => item.gatewayOrderId === orderId);
  if (!order) return NextResponse.json({ error: "Order record was not found." }, { status: 404 });
  if (order.paymentStatus !== "PAID") {
    order.paymentStatus = "PAID";
    order.status = "CONFIRMED";
    order.paymentId = paymentId;
    await fs.writeFile(file, JSON.stringify(orders, null, 2), "utf8");
    await decrementStock(order.items || []);

    // Count the redemption once, when the payment actually succeeds. The admin
    // coupon list reads this number.
    const code = normalizeCode(order.coupon || "");
    if (code) {
      await withLock("coupons.json", async () => {
        const coupons = await readCoupons();
        const coupon = coupons.find(entry => entry.code === code);
        if (!coupon) return;
        coupon.used += 1;
        await writeCoupons(coupons);
      });
    }
  }
  return NextResponse.json({ verified: true, orderNumber: order.orderNumber });
}
