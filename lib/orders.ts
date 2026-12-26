import { readJson, withLock, writeJson } from "@/lib/server-store";
import { decrementStock } from "@/lib/inventory";
import { normalizeCode, readCoupons, writeCoupons } from "@/lib/admin/store";

// Single place that reads and writes data/orders.json. Every mutation runs
// under one lock so a Razorpay redirect (verify) and the Razorpay webhook can
// arrive at the same instant without double-decrementing stock, double-counting
// a coupon or overwriting each other's changes.

export type OrderItem = { productId: number; name: string; sku: string; quantity: number; unitPrice: number; colour: string };

export type OrderCustomer = { name: string; email: string; phone: string; address: string; city: string; state: string; pin: string };

export type OrderShipment = {
  provider: "shiprocket";
  status: "PENDING" | "CREATED" | "MOCK" | "FAILED";
  mock?: boolean;
  shipmentId?: string;
  awb?: string;
  courier?: string;
  trackingUrl?: string;
  note?: string;
  lastEvent?: string;
  lastEventAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type StoredOrder = {
  gatewayOrderId?: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  total: number;
  subtotal: number;
  shipping: number;
  discount?: number;
  coupon?: string;
  customer: OrderCustomer;
  items: OrderItem[];
  paymentId?: string;
  paymentMethod?: string;
  paidAt?: string;
  failedAt?: string;
  failureReason?: string;
  shipment?: OrderShipment;
};

const ORDERS_FILE = "orders.json";
const LOCK = "orders.json";

export async function readOrders(): Promise<StoredOrder[]> {
  const raw = await readJson<StoredOrder[] | null>(ORDERS_FILE, null);
  return Array.isArray(raw) ? raw : [];
}

export function findOrder(orders: StoredOrder[], reference: string): StoredOrder | undefined {
  const needle = reference.trim().toLowerCase();
  if (!needle) return undefined;
  return orders.find(order => order.orderNumber?.toLowerCase() === needle || (order.gatewayOrderId || "").toLowerCase() === needle);
}

/** Runs a read-modify-write cycle on orders.json under the shared lock. */
export function updateOrders<T>(task: (orders: StoredOrder[]) => T | Promise<T>): Promise<T> {
  return withLock(LOCK, async () => {
    const orders = await readOrders();
    const result = await task(orders);
    await writeJson(ORDERS_FILE, orders);
    return result;
  });
}

export async function appendOrder(order: StoredOrder): Promise<void> {
  await updateOrders(orders => {
    orders.unshift(order);
  });
}

export type MarkPaidResult =
  | { ok: true; order: StoredOrder; alreadyPaid: boolean }
  | { ok: false; reason: "not_found" };

/**
 * Marks an order paid exactly once. Safe to call from both the browser verify
 * route and the Razorpay webhook in any order or simultaneously: stock is
 * decremented and the coupon redemption counted only on the first transition.
 */
export async function markOrderPaid(reference: string, paymentId: string): Promise<MarkPaidResult> {
  const result = await updateOrders(orders => {
    const order = findOrder(orders, reference);
    if (!order) return { ok: false as const, reason: "not_found" as const };
    if (order.paymentStatus === "PAID") return { ok: true as const, order, alreadyPaid: true };
    order.paymentStatus = "PAID";
    order.status = "CONFIRMED";
    order.paymentId = paymentId || order.paymentId;
    order.paidAt = new Date().toISOString();
    delete order.failureReason;
    return { ok: true as const, order, alreadyPaid: false };
  });

  if (result.ok && !result.alreadyPaid) {
    const order = result.order;
    try {
      await decrementStock(order.items || []);
    } catch (error) {
      console.error("Stock decrement failed after payment:", error instanceof Error ? error.message : error);
    }
    // Count the redemption once, when the payment actually succeeds.
    const code = normalizeCode(order.coupon || "");
    if (code) {
      try {
        await withLock("coupons.json", async () => {
          const coupons = await readCoupons();
          const coupon = coupons.find(entry => entry.code === code);
          if (!coupon) return;
          coupon.used += 1;
          await writeCoupons(coupons);
        });
      } catch (error) {
        console.error("Coupon redemption count failed:", error instanceof Error ? error.message : error);
      }
    }
  }
  return result;
}

/**
 * Marks an unpaid order's payment as failed. Never downgrades an order that is
 * already PAID, and recording the same failure twice is a no-op.
 */
export async function markOrderPaymentFailed(reference: string, reason?: string): Promise<{ updated: boolean; found: boolean }> {
  return updateOrders(orders => {
    const order = findOrder(orders, reference);
    if (!order) return { updated: false, found: false };
    if (order.paymentStatus === "PAID") return { updated: false, found: true };
    if (order.paymentStatus === "FAILED") return { updated: false, found: true };
    order.paymentStatus = "FAILED";
    order.status = "PAYMENT_FAILED";
    order.failedAt = new Date().toISOString();
    if (reason) order.failureReason = reason.slice(0, 240);
    return { updated: true, found: true };
  });
}

/** Stores Shiprocket shipment details on an order. */
export async function attachShipment(orderNumber: string, patch: Partial<OrderShipment> & Pick<OrderShipment, "status" | "provider">): Promise<StoredOrder | null> {
  return updateOrders(orders => {
    const order = orders.find(entry => entry.orderNumber === orderNumber);
    if (!order) return null;
    const now = new Date().toISOString();
    order.shipment = { ...(order.shipment || { createdAt: now }), ...patch, updatedAt: now } as OrderShipment;
    return order;
  });
}
