import { NextResponse } from "next/server";
import { couponEligibility, normalizeCode, readCoupons } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Cart preview for a coupon. The order total is recomputed again on the server
// when payment starts, so a tampered subtotal here can never change the amount
// actually charged.
const attempts = new Map<string, { count: number; reset: number }>();
function limited(ip: string) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || now > entry.reset) {
    attempts.set(ip, { count: 1, reset: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 12;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) {
    return NextResponse.json({ error: "Too many coupon attempts. Try again in a minute." }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { code?: string; subtotal?: number } | null;
  const code = normalizeCode(String(body?.code || ""));
  const subtotal = Math.max(0, Math.round(Number(body?.subtotal) || 0));
  if (!code) return NextResponse.json({ error: "Enter a coupon code." }, { status: 400 });

  const coupons = await readCoupons();
  const coupon = coupons.find(entry => entry.code === code);
  const result = couponEligibility(coupon, subtotal);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 409 });

  return NextResponse.json({
    code: coupon!.code,
    description: coupon!.description,
    type: coupon!.type,
    value: coupon!.value,
    discount: result.discount,
    message: `${coupon!.code} applied — you save ₹${result.discount.toLocaleString("en-IN")}.`,
  });
}
