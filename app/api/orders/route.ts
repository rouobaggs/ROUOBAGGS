import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { findOrder, readOrders, updateOrders } from "@/lib/orders";

export const runtime = "nodejs";

// Customer order lookup (by order number) and admin order management. All
// writes go through lib/orders.ts so they share one lock with the payment
// verification and webhook handlers.

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const number = searchParams.get("number")?.trim();
  const orders = await readOrders();
  if (number) {
    const order = findOrder(orders, number);
    if (!order) return NextResponse.json({ error: "Order not found. Check the order number from your confirmation." }, { status: 404 });
    return NextResponse.json({ order });
  }
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  return NextResponse.json({ orders });
}

const updateSchema = z.object({
  orderNumber: z.string().min(1),
  status: z.string().trim().min(2).max(40).optional(),
  paymentStatus: z.string().trim().min(2).max(40).optional(),
});

export async function PATCH(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });

  const order = await updateOrders(orders => {
    const target = orders.find(entry => entry.orderNumber === parsed.data.orderNumber);
    if (!target) return null;
    if (parsed.data.status) target.status = parsed.data.status;
    if (parsed.data.paymentStatus) target.paymentStatus = parsed.data.paymentStatus;
    return target;
  });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  return NextResponse.json({ order });
}
