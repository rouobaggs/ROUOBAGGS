import { NextResponse } from "next/server";
import { attachShipment, findOrder, readOrders } from "@/lib/orders";
import { shiprocketWebhookConfigured, verifyShiprocketWebhook } from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shiprocket status webhook. The signature (HMAC-SHA256 of the raw body with
// SHIPROCKET_WEBHOOK_TOKEN) or a matching `token` field in the body is required.
// The handler is idempotent: it records the latest status on the matching order
// and re-delivery of the same event simply rewrites the same values.

type ShiprocketEvent = {
  awb?: string;
  awb_code?: string;
  shipment_id?: string | number;
  order_id?: string | number;
  channel_order_id?: string | number;
  current_status?: string;
  status?: string;
  event?: string;
  courier_name?: string;
  etd?: string;
  sr_order_id?: string | number;
};

function eventSummary(body: ShiprocketEvent): string {
  const status = body.current_status || body.status || body.event || "";
  return String(status).trim().slice(0, 180) || "Shipment update";
}

export async function POST(request: Request) {
  if (!shiprocketWebhookConfigured()) {
    return NextResponse.json({ error: "Shiprocket webhook is not configured." }, { status: 503 });
  }
  const raw = await request.text();
  const signature = request.headers.get("x-shiprocket-signature") || request.headers.get("x-api-key") || null;
  if (!verifyShiprocketWebhook(raw, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let body: ShiprocketEvent;
  try {
    body = JSON.parse(raw) as ShiprocketEvent;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const awb = body.awb_code || body.awb || "";
  const shipmentId = body.shipment_id ? String(body.shipment_id) : "";
  const channelRef = body.channel_order_id ? String(body.channel_order_id) : "";
  const orderRef = body.order_id ? String(body.order_id) : "";

  try {
    const orders = await readOrders();
    // Match by our order number / Razorpay id first, then by stored Shiprocket ids.
    const order =
      (channelRef && findOrder(orders, channelRef)) ||
      (orderRef && orders.find(entry => entry.orderNumber === orderRef)) ||
      (shipmentId && orders.find(entry => entry.shipment?.shipmentId === shipmentId)) ||
      (awb && orders.find(entry => entry.shipment?.awb === awb)) ||
      undefined;

    if (!order) {
      // Not one of our orders; acknowledge so Shiprocket does not keep retrying.
      return NextResponse.json({ received: true, matched: false });
    }

    const summary = eventSummary(body) || (awb ? `Tracking update (${awb})` : "Shipment update");
    await attachShipment(order.orderNumber, {
      provider: "shiprocket",
      status: "CREATED",
      ...(shipmentId && !order.shipment?.shipmentId ? { shipmentId } : {}),
      ...(awb && !order.shipment?.awb ? { awb } : {}),
      ...(body.courier_name && !order.shipment?.courier ? { courier: body.courier_name } : {}),
      lastEvent: summary,
      lastEventAt: new Date().toISOString(),
    });
    return NextResponse.json({ received: true, matched: true, orderNumber: order.orderNumber });
  } catch (error) {
    console.error("Shiprocket webhook handling failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not update shipment." }, { status: 500 });
  }
}
