import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import Razorpay from "razorpay";
import { z } from "zod";
import { products as seedProducts, type Product } from "@/lib/catalog";
import { couponEligibility, normalizeCode, readCoupons } from "@/lib/admin/store";
import { appendOrder, type OrderItem } from "@/lib/orders";

export const runtime = "nodejs";

const orderInput = z.object({
  items: z
    .array(z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(20), colour: z.string().max(40).optional() }))
    .min(1)
    .max(30),
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().email().max(200),
    phone: z.string().trim().min(8).max(20),
    address: z.string().trim().min(8).max(300),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pin: z.string().regex(/^\d{6}$/),
  }),
  code: z.string().trim().max(24).optional(),
});

const dataPath = (name: string) => path.join(process.cwd(), "data", name);

async function readProducts(): Promise<Product[]> {
  try {
    return JSON.parse(await fs.readFile(dataPath("catalog.json"), "utf8"));
  } catch {
    return seedProducts;
  }
}

// Creates a Razorpay order from totals calculated on the server only. The
// browser's cart is treated as a request: every price, stock check and coupon
// is re-evaluated here before the gateway is called.
export async function POST(request: Request) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return NextResponse.json({ error: "Online payment is not configured. Add Razorpay keys on the server." }, { status: 503 });
  }
  const parsed = orderInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Check your contact, delivery details and cart." }, { status: 400 });
  }
  const products = await readProducts();
  const lines: OrderItem[] = [];
  for (const item of parsed.data.items) {
    const product = products.find(entry => entry.id === item.productId);
    if (!product || (product as Product & { available?: boolean }).available === false) {
      return NextResponse.json({ error: "A product in your bag is no longer available." }, { status: 409 });
    }
    const colour = item.colour || product.colors[0] || "";
    const variant = colour ? product.variants?.find(entry => entry.colour.toLowerCase() === colour.toLowerCase()) : undefined;
    const stock = variant ? variant.stock : product.stock;
    if (stock < item.quantity) {
      return NextResponse.json(
        {
          error:
            stock === 0
              ? `${product.name}${colour ? ` in ${colour}` : ""} is sold out.`
              : `Only ${stock} units of ${product.name}${colour ? ` in ${colour}` : ""} remain.`,
        },
        { status: 409 },
      );
    }
    lines.push({ productId: product.id, name: product.name, sku: variant?.sku || product.sku, quantity: item.quantity, unitPrice: product.price, colour });
  }
  const subtotal = lines.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shipping = subtotal >= 2500 ? 0 : 99;

  // The coupon is re-checked against the server subtotal, never the browser's.
  const code = normalizeCode(parsed.data.code || "");
  let discount = 0;
  if (code) {
    const coupons = await readCoupons();
    const result = couponEligibility(coupons.find(entry => entry.code === code), subtotal);
    if (result.error) return NextResponse.json({ error: result.error }, { status: 409 });
    discount = result.discount;
  }
  const payable = subtotal + shipping - discount;
  if (payable < 1) {
    return NextResponse.json(
      { error: "This coupon covers the whole order. Remove it to pay for delivery, or contact us to place the order." },
      { status: 409 },
    );
  }

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  let gatewayOrder: { id: string; amount: number | string; currency: string };
  try {
    gatewayOrder = await razorpay.orders.create({
      amount: payable * 100,
      currency: "INR",
      receipt: `ROUO-${Date.now()}`,
      notes: { email: parsed.data.customer.email, ...(code ? { coupon: code } : {}) },
    });
  } catch (error) {
    console.error("Razorpay order creation failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The payment service could not create an order. Please try again." }, { status: 502 });
  }

  try {
    await appendOrder({
      gatewayOrderId: gatewayOrder.id,
      orderNumber: `RO-${Date.now().toString(36).toUpperCase()}`,
      status: "AWAITING_PAYMENT",
      paymentStatus: "PENDING",
      createdAt: new Date().toISOString(),
      total: payable,
      subtotal,
      shipping,
      ...(discount ? { discount, coupon: code } : {}),
      customer: parsed.data.customer,
      items: lines,
    });
  } catch (error) {
    console.error("Could not record the new order:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The order could not be recorded. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ keyId, orderId: gatewayOrder.id, amount: gatewayOrder.amount, currency: gatewayOrder.currency, subtotal, shipping, discount, payable });
}
