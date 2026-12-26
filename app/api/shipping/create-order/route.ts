import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/admin/store";
import { attachShipment, findOrder, readOrders } from "@/lib/orders";
import { createShipment } from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Admin-only: creates a Shiprocket shipment for a paid order. Calling it again
// for an order that already has a Shiprocket shipment id returns that shipment
// instead of creating a duplicate. When Shiprocket credentials are missing the
// order is marked with a PENDING (mock) shipment and the response says so.

const schema = z.object({ orderNumber: z.string().trim().min(3).max(60) });

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Order number is required." }, { status: 400 });

  const orders = await readOrders();
  const order = findOrder(orders, parsed.data.orderNumber);
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  if (order.paymentStatus !== "PAID") {
    return NextResponse.json({ error: "Only paid orders can be shipped. This order is not marked paid yet." }, { status: 409 });
  }
  if (order.shipment?.shipmentId && order.shipment.status === "CREATED") {
    return NextResponse.json({ orderNumber: order.orderNumber, configured: true, ok: true, pending: false, alreadyCreated: true, shipment: order.shipment });
  }

  const result = await createShipment(order);
  const now = new Date().toISOString();
  const updated = await attachShipment(order.orderNumber, {
    provider: "shiprocket",
    status: result.ok ? "CREATED" : result.pending ? (result.mock ? "MOCK" : "PENDING") : "FAILED",
    ...(result.mock ? { mock: true } : {}),
    ...(result.shipmentId ? { shipmentId: result.shipmentId } : {}),
    ...(result.awb ? { awb: result.awb } : {}),
    ...(result.courier ? { courier: result.courier } : {}),
    ...(result.error ? { note: result.error } : {}),
    ...(result.note ? { note: result.note } : {}),
    ...(order.shipment ? {} : { createdAt: now }),
  });

  await logActivity(admin.email || admin.name || "admin", "shipment.create", order.orderNumber).catch(() => undefined);

  return NextResponse.json(
    {
      orderNumber: order.orderNumber,
      configured: result.configured,
      ok: result.ok,
      pending: result.pending,
      mock: Boolean(result.mock),
      shipment: updated?.shipment,
      ...(result.shipmentId ? { shipmentId: result.shipmentId } : {}),
      ...(result.awb ? { awb: result.awb } : {}),
      ...(result.courier ? { courier: result.courier } : {}),
      ...(result.note ? { note: result.note } : {}),
      ...(result.error ? { error: result.error } : {}),
    },
    { status: result.ok || result.pending ? 200 : 502 },
  );
}
