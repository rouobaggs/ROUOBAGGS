import { NextResponse } from "next/server";
import { readCatalogSafe, availableStock } from "@/lib/inventory";
import { couponEligibility, normalizeCode, readCoupons } from "@/lib/admin/store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { items?: { productId?: number; quantity?: number; colour?: string }[]; code?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  if (!Array.isArray(body.items) || body.items.length === 0) return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
  const products = await readCatalogSafe();
  if (!products.length) return NextResponse.json({ error: "Catalogue unavailable" }, { status: 503 });
  let subtotal = 0;
  for (const item of body.items) {
    const product = products.find(p => p.id === item.productId);
    if (!product) return NextResponse.json({ error: "Invalid product" }, { status: 400 });
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) return NextResponse.json({ error: "Quantity must be a positive whole number" }, { status: 400 });
    const stock = availableStock(product, item.colour);
    if (stock < quantity) return NextResponse.json({ error: stock === 0 ? `${product.name}${item.colour ? ` in ${item.colour}` : ""} is sold out` : `Only ${stock} units of ${product.name}${item.colour ? ` in ${item.colour}` : ""} are available` }, { status: 409 });
    subtotal += product.price * quantity;
  }
  const shipping = subtotal >= 2500 ? 0 : 99;

  // A coupon is only a preview here. The amount charged is recalculated in
  // /api/payment/order from the same helper.
  const code = normalizeCode(String(body.code || ""));
  let discount = 0;
  let couponMessage: string | undefined;
  let couponError: string | undefined;
  if (code) {
    const coupons = await readCoupons();
    const result = couponEligibility(coupons.find(entry => entry.code === code), subtotal);
    discount = result.discount;
    if (result.error) couponError = result.error;
    else couponMessage = `${code} saves ₹${discount.toLocaleString("en-IN")}`;
  }

  return NextResponse.json({
    subtotal,
    shipping,
    discount,
    payable: Math.max(0, subtotal + shipping - discount),
    coupon: code || undefined,
    couponMessage,
    couponError,
    currency: "INR",
  });
}
