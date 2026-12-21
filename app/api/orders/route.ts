import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";

export const runtime = "nodejs";
const file = () => path.join(process.cwd(), "data", "orders.json");


async function readOrders() {
  try { const raw = JSON.parse(await fs.readFile(file(), "utf8")); return Array.isArray(raw) ? raw : []; }
  catch { return []; }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const number = searchParams.get("number")?.trim();
  const orders = await readOrders();
  if (number) {
    const order = orders.find((o: Record<string, unknown>) => String(o.orderNumber).toLowerCase() === number.toLowerCase() || String(o.gatewayOrderId || "").toLowerCase() === number.toLowerCase());
    if (!order) return NextResponse.json({ error: "Order not found. Check the order number from your confirmation." }, { status: 404 });
    return NextResponse.json({ order });
  }
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  return NextResponse.json({ orders });
}

const updateSchema = z.object({ orderNumber: z.string().min(1), status: z.string().trim().min(2).max(40).optional(), paymentStatus: z.string().trim().min(2).max(40).optional() });

export async function PATCH(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  const orders = await readOrders();
  const order = orders.find((o: Record<string, unknown>) => o.orderNumber === parsed.data.orderNumber);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (parsed.data.status) order.status = parsed.data.status;
  if (parsed.data.paymentStatus) order.paymentStatus = parsed.data.paymentStatus;
  await fs.writeFile(file(), JSON.stringify(orders, null, 2), "utf8");
  return NextResponse.json({ order });
}
