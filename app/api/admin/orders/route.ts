import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { readOrders, writeOrders, type OrderRow } from "@/lib/admin/data";
import { logActivity } from "@/lib/admin/store";
import { withLock } from "@/lib/server-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = [
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "PROCESSING",
  "PACKED",
  "SHIPPED",
  "OUT FOR DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "RETURNED",
];

const PAYMENTS = ["PENDING", "PAID", "FAILED", "REFUNDED"];

export async function GET() {
  if (!(await requirePermission("orders"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }
  const orders = await readOrders();
  return NextResponse.json({ orders });
}

type PatchBody = {
  orderNumber?: string;
  status?: string;
  paymentStatus?: string;
  notes?: string;
  tracking?: { carrier?: string; trackingNumber?: string; url?: string } | null;
  refund?: { action?: "request" | "approve" | "reject" | "complete"; amount?: number; reason?: string; note?: string };
};

export async function PATCH(request: Request) {
  const admin = await requirePermission("orders");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as PatchBody | null;
  const orderNumber = body?.orderNumber?.trim();
  if (!orderNumber) return NextResponse.json({ error: "Order number required" }, { status: 400 });

  const result = await withLock("orders.json", async () => {
    const orders = await readOrders();
    const order = orders.find(entry => entry.orderNumber === orderNumber);
    if (!order) return { error: "That order no longer exists.", status: 404 };

    const changes: string[] = [];

    if (body?.status) {
      const status = body.status.toUpperCase();
      if (!STATUSES.includes(status)) return { error: "Choose a valid order status.", status: 400 };
      order.status = status;
      changes.push(`status ${status.toLowerCase()}`);
    }

    if (body?.paymentStatus) {
      const payment = body.paymentStatus.toUpperCase();
      if (!PAYMENTS.includes(payment)) return { error: "Choose a valid payment status.", status: 400 };
      order.paymentStatus = payment;
      changes.push(`payment ${payment.toLowerCase()}`);
    }

    if (body?.notes !== undefined) {
      order.notes = body.notes.slice(0, 1000);
      changes.push("notes");
    }

    if (body?.tracking !== undefined) {
      if (body.tracking === null) {
        order.tracking = undefined;
        changes.push("tracking cleared");
      } else {
        const carrier = (body.tracking.carrier || "").trim().slice(0, 60);
        const trackingNumber = (body.tracking.trackingNumber || "").trim().slice(0, 80);
        const url = (body.tracking.url || "").trim().slice(0, 400);
        if (!carrier || !trackingNumber) {
          return { error: "Add both a carrier and a tracking number.", status: 400 };
        }
        order.tracking = { carrier, trackingNumber, ...(url ? { url } : {}), updatedAt: new Date().toISOString() };
        changes.push(`tracking ${trackingNumber}`);
        // Adding tracking is a shipment event; keep the status honest without
        // overriding a later state such as Delivered.
        if (["CONFIRMED", "PROCESSING", "PACKED"].includes(order.status)) order.status = "SHIPPED";
      }
    }

    if (body?.refund?.action) {
      const action = body.refund.action;
      const amount = Number(body.refund.amount);
      const reason = (body.refund.reason || "").trim().slice(0, 300);
      const note = (body.refund.note || "").trim().slice(0, 300);
      const now = new Date().toISOString();

      if (action === "request") {
        if (order.paymentStatus !== "PAID" && order.paymentStatus !== "REFUNDED") {
          return { error: "Only a paid order can be refunded.", status: 409 };
        }
        if (order.refund && order.refund.status !== "REJECTED") {
          return { error: "This order already has a refund in progress.", status: 409 };
        }
        const requested = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : Math.round(order.total || 0);
        if (!requested) return { error: "Enter a refund amount.", status: 400 };
        if (requested > Math.round(order.total || 0)) {
          return { error: "The refund cannot exceed the order total.", status: 400 };
        }
        order.refund = {
          status: "REQUESTED",
          amount: requested,
          reason: reason || "Customer return",
          ...(note ? { note } : {}),
          requestedAt: now,
          updatedAt: now,
        };
        order.returnStatus = "REQUESTED";
        changes.push(`refund requested ${requested}`);
      }

      if (action === "approve" || action === "reject" || action === "complete") {
        if (!order.refund) return { error: "There is no refund to update.", status: 409 };
        if (order.refund.status === "REJECTED" && action === "approve") {
          return { error: "Start a new request instead of approving a rejected one.", status: 409 };
        }
        if (action === "complete" && order.refund.status !== "APPROVED") {
          return { error: "Approve the refund before completing it.", status: 409 };
        }
        const nextAmount = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : order.refund.amount;
        if (nextAmount > Math.round(order.total || 0)) {
          return { error: "The refund cannot exceed the order total.", status: 400 };
        }
        order.refund = {
          ...order.refund,
          status: action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : "COMPLETED",
          amount: nextAmount,
          ...(note ? { note } : {}),
          updatedAt: now,
        };
        if (action === "reject") {
          order.returnStatus = "REJECTED";
        } else if (action === "complete") {
          order.paymentStatus = "REFUNDED";
          order.returnStatus = "COMPLETED";
        } else {
          order.returnStatus = "APPROVED";
        }
        changes.push(`refund ${order.refund.status.toLowerCase()}`);
      }
    }

    if (!changes.length) return { error: "Nothing to update.", status: 400 };

    await writeOrders(orders);
    await logActivity(admin.email, "Updated order", `${order.orderNumber}: ${changes.join(", ")}`);
    return { order };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export type { OrderRow };
