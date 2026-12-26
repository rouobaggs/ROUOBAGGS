import { NextResponse } from "next/server";
import { findOrder, readOrders } from "@/lib/orders";
import { trackShipment } from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public tracking endpoint used by the storefront tracking page. Accepts a ROUO
// order number (RO-…) or the Razorpay order id. Only shipment progress is
// returned — never customer details. When Shiprocket is not configured, or the
// order has no courier yet, the response is a safe "pending" state.

export async function GET(_request: Request, context: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await context.params;
  const order = findOrder(await readOrders(), decodeURIComponent(orderId || ""));
  if (!order) {
    return NextResponse.json({ found: false, error: "Order not found. Check the order number from your confirmation." }, { status: 404 });
  }

  const shipment = order.shipment;
  const orderStatus = {
    orderNumber: order.orderNumber,
    paymentStatus: order.paymentStatus,
    status: order.status,
  };

  const live = await trackShipment({ orderId: shipment?.shipmentId, awb: shipment?.awb });
  return NextResponse.json(
    {
      found: true,
      ...orderStatus,
      shipment: shipment
        ? {
            status: shipment.status,
            mock: Boolean(shipment.mock),
            courier: live.courier || shipment.courier || null,
            awb: live.awb || shipment.awb || null,
            trackingUrl: shipment.trackingUrl || null,
            lastEvent: shipment.lastEvent || null,
            lastEventAt: shipment.lastEventAt || null,
            updatedAt: shipment.updatedAt,
          }
        : null,
      tracking: {
        configured: live.configured,
        pending: live.pending || !shipment,
        status: live.status,
        estimatedDelivery: live.estimatedDelivery || null,
        events: live.events,
        message: live.message || null,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
