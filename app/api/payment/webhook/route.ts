import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { decrementStock } from "@/lib/inventory";

export const runtime = "nodejs";

type StoredOrder = {
  gatewayOrderId: string;
  paymentStatus: string;
  status: string;
  paymentId?: string;
  items?: { productId: number; quantity: number; colour?: string }[];
};

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  const raw = await request.text();
  const expected = createHmac("sha256", secret).update(raw).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "hex"); } catch { return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 }); }
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  let event: { event?: string; payload?: { order?: { entity?: { id?: string } }; payment?: { entity?: { id?: string; order_id?: string } } } };
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid payload." }, { status: 400 }); }
  if (event.event !== "payment.captured" && event.event !== "order.paid") return NextResponse.json({ received: true });
  const payment = event.payload?.payment?.entity;
  const orderId = payment?.order_id || event.payload?.order?.entity?.id;
  if (!orderId) return NextResponse.json({ received: true });
  const file = path.join(process.cwd(), "data", "orders.json");
  try {
    const orders = JSON.parse(await fs.readFile(file, "utf8")) as StoredOrder[];
    const order = orders.find(item => item.gatewayOrderId === orderId);
    if (order && order.paymentStatus !== "PAID") {
      order.paymentStatus = "PAID";
      order.status = "CONFIRMED";
      order.paymentId = payment?.id;
      await fs.writeFile(file, JSON.stringify(orders, null, 2), "utf8");
      await decrementStock(order.items || []);
    }
  } catch { return NextResponse.json({ error: "Could not update order." }, { status: 500 }); }
  return NextResponse.json({ received: true });
}
