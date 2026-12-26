import { createHmac, timingSafeEqual } from "node:crypto";
import type { StoredOrder } from "@/lib/orders";

// Shiprocket service layer.
// - Token manager: logs in with SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD once and
//   caches the bearer token on globalThis (survives dev hot reloads), refreshing
//   it automatically when it is about to expire or the API answers 401.
// - Every function degrades safely when credentials are absent: pincode checks
//   return a clearly flagged demo estimate, shipment creation is saved as
//   PENDING (never fails checkout), and tracking reports "pending".
// No credential ever leaves the server.

const DEFAULT_BASE = "https://apiv2.shiprocket.in/v1/external";
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 25_000;

export type ShiprocketConfig = { email: string; password: string; base: string; pickupLocation: string; pickupPincode: string };

export function shiprocketConfig(): ShiprocketConfig | null {
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  if (!email || !password) return null;
  return {
    email,
    password,
    base: (process.env.SHIPROCKET_API_BASE || DEFAULT_BASE).trim().replace(/\/+$/, ""),
    pickupLocation: (process.env.SHIPROCKET_PICKUP_LOCATION || "Primary").trim(),
    pickupPincode: (process.env.SHIPROCKET_PICKUP_PINCODE || "400001").trim(),
  };
}

export const shiprocketConfigured = () => Boolean(shiprocketConfig());
export const shiprocketWebhookConfigured = () => Boolean(process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim());

type TokenCache = { token: string; expiresAt: number };
const globalCache = globalThis as unknown as { __rouoShiprocketToken?: TokenCache | null };

function clearToken() {
  globalCache.__rouoShiprocketToken = null;
}

type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string };

async function fetchJson<T>(url: string, init: RequestInit): Promise<{ status: number; ok: boolean; data: T | null; networkError?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
    const data = (await res.json().catch(() => null)) as T | null;
    return { status: res.status, ok: res.ok, data };
  } catch (error) {
    return { status: 0, ok: false, data: null, networkError: error instanceof Error && error.name === "AbortError" ? "Shiprocket did not respond in time." : "Could not reach Shiprocket." };
  } finally {
    clearTimeout(timer);
  }
}

function apiMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message.trim()) return record.message.trim().slice(0, 200);
    if (typeof record.error === "string" && record.error.trim()) return record.error.trim().slice(0, 200);
    if (record.errors && typeof record.errors === "object") {
      const first = Object.values(record.errors as Record<string, unknown>)[0];
      if (first) return String(first).slice(0, 200);
    }
  }
  return fallback;
}

async function getToken(force = false): Promise<{ token: string } | { error: string }> {
  const config = shiprocketConfig();
  if (!config) return { error: "Shiprocket credentials are not configured." };
  const cached = globalCache.__rouoShiprocketToken;
  if (!force && cached && cached.expiresAt > Date.now() + 60_000) return { token: cached.token };

  const res = await fetchJson<{ token?: string; message?: string }>(`${config.base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: config.email, password: config.password }),
  });
  if (!res.ok || !res.data?.token) {
    return { error: res.networkError || apiMessage(res.data, "Shiprocket login failed. Check SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD.") };
  }
  globalCache.__rouoShiprocketToken = { token: res.data.token, expiresAt: Date.now() + TOKEN_TTL_MS };
  return { token: res.data.token };
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<ApiResult<T>> {
  const config = shiprocketConfig();
  if (!config) return { ok: false, status: 503, error: "Shiprocket credentials are not configured." };
  const auth = await getToken(false);
  if ("error" in auth) return { ok: false, status: 502, error: auth.error };

  const res = await fetchJson<T>(`${config.base}${path}`, {
    method: init.method || "GET",
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: "application/json",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });

  if (res.status === 401 && retry) {
    // Token revoked or expired early: log in again once and repeat.
    clearToken();
    const fresh = await getToken(true);
    if ("error" in fresh) return { ok: false, status: 502, error: fresh.error };
    return request<T>(path, init, false);
  }

  if (!res.ok) {
    return { ok: false, status: res.status || 502, error: res.networkError || apiMessage(res.data, `Shiprocket request failed (HTTP ${res.status}).`) };
  }
  return { ok: true, status: res.status, data: (res.data || {}) as T };
}

// ---------------------------------------------------------------------------
// Serviceability / pincode check
// ---------------------------------------------------------------------------

export type PincodeCourier = { name: string; rate: number; estimatedDays: number | null };
export type PincodeResult = {
  configured: boolean;
  mock: boolean;
  pincode: string;
  serviceable: boolean;
  codAvailable: boolean;
  estimatedDays: number | null;
  couriers: PincodeCourier[];
  message?: string;
};

function mockEstimate(pincode: string, pickupPincode: string): number {
  const a = Number(pincode[0]);
  const b = Number(pickupPincode[0]);
  const distance = Math.abs(a - b);
  if (distance === 0) return 2;
  if (distance === 1) return 3;
  if (distance <= 3) return 5;
  return 6;
}

export async function checkPincode(pincode: string, weightKg = 0.8): Promise<PincodeResult> {
  const config = shiprocketConfig();
  if (!config) {
    const days = mockEstimate(pincode, envPickupPincode());
    return {
      configured: false,
      mock: true,
      pincode,
      serviceable: true,
      codAvailable: false,
      estimatedDays: days,
      couriers: [],
      message: `Demo estimate: about ${days} business day${days === 1 ? "" : "s"} (prepaid only). Connect Shiprocket to show live delivery dates and charges.`,
    };
  }

  const weight = Math.min(Math.max(Number(weightKg) || 0.8, 0.1), 20);
  const query = `pickup_postcode=${encodeURIComponent(config.pickupPincode)}&delivery_postcode=${encodeURIComponent(pincode)}&weight=${weight}&cod=0`;
  const res = await request<{ data?: { available_courier_companies?: Record<string, unknown>[]; serviceable?: boolean } }>(`/courier/serviceability/?${query}`);
  if (!res.ok) {
    return { configured: true, mock: false, pincode, serviceable: false, codAvailable: false, estimatedDays: null, couriers: [], message: res.error };
  }
  const couriers = (res.data.data?.available_courier_companies || [])
    .map(entry => ({
      name: String(entry.courier_name || "Courier"),
      rate: Number(entry.rate) || 0,
      estimatedDays: entry.estimated_delivery_days ? Number(entry.estimated_delivery_days) || null : null,
    }))
    .sort((a, b) => a.rate - b.rate || (a.estimatedDays ?? 99) - (b.estimatedDays ?? 99))
    .slice(0, 6);
  const fastest = [...couriers].sort((a, b) => (a.estimatedDays ?? 99) - (b.estimatedDays ?? 99))[0];
  return {
    configured: true,
    mock: false,
    pincode,
    serviceable: couriers.length > 0,
    codAvailable: false,
    estimatedDays: fastest?.estimatedDays ?? null,
    couriers,
    ...(couriers.length === 0 ? { message: "Deliveries to this pincode are not available right now. Try another address or contact us." } : {}),
  };
}

function envPickupPincode() {
  return (process.env.SHIPROCKET_PICKUP_PINCODE || "400001").trim();
}

// ---------------------------------------------------------------------------
// Create shipment
// ---------------------------------------------------------------------------

export type CreateShipmentResult = {
  configured: boolean;
  ok: boolean;
  pending: boolean;
  mock?: boolean;
  shipmentId?: string;
  awb?: string;
  courier?: string;
  error?: string;
  note?: string;
};

export async function createShipment(order: StoredOrder): Promise<CreateShipmentResult> {
  const config = shiprocketConfig();
  if (!config) {
    return {
      configured: false,
      ok: false,
      pending: true,
      mock: true,
      note: "Shiprocket credentials are not configured. The shipment is saved as pending and can be created once the server is connected.",
    };
  }

  const nameParts = order.customer.name.trim().split(/\s+/);
  const firstName = nameParts[0] || "ROUO Customer";
  const lastName = nameParts.slice(1).join(" ") || ".";
  const weightKg = Math.min(Math.max(Number(process.env.SHIPROCKET_DEFAULT_WEIGHT_KG) || 0.8, 0.1), 20);

  const payload = {
    order_id: order.orderNumber,
    order_date: new Date(order.createdAt || Date.now()).toISOString().slice(0, 10),
    pickup_location: config.pickupLocation,
    comment: "ROUO order",
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: order.customer.address,
    billing_address_2: "",
    billing_city: order.customer.city,
    billing_pincode: order.customer.pin,
    billing_state: order.customer.state,
    billing_country: "India",
    billing_email: order.customer.email,
    billing_phone: order.customer.phone,
    shipping_is_billing: true,
    order_items: order.items.map(item => ({
      name: item.name,
      sku: item.sku || `ROUO-${item.productId}`,
      units: item.quantity,
      selling_price: item.unitPrice,
      discount: 0,
      tax: 0,
    })),
    payment_method: "Prepaid",
    shipping_charges: order.shipping || 0,
    giftwrap_charges: 0,
    transaction_charges: 0,
    total_discount: order.discount || 0,
    sub_total: order.total,
    length: 30,
    breadth: 25,
    height: 12,
    weight: weightKg,
  };

  const res = await request<{ shipment_id?: string | number; order_id?: string | number; awb_code?: string; courier_name?: string; status?: string; message?: string }>(
    "/orders/create/adhoc",
    { method: "POST", body: payload },
  );
  if (!res.ok) return { configured: true, ok: false, pending: false, error: res.error };
  return {
    configured: true,
    ok: true,
    pending: false,
    shipmentId: res.data.shipment_id ? String(res.data.shipment_id) : undefined,
    awb: res.data.awb_code || undefined,
    courier: res.data.courier_name || undefined,
  };
}

// ---------------------------------------------------------------------------
// Tracking
// ---------------------------------------------------------------------------

export type TrackEvent = { date: string; activity: string; location?: string };
export type TrackResult = {
  configured: boolean;
  ok: boolean;
  pending: boolean;
  status: string | null;
  courier?: string;
  awb?: string;
  estimatedDelivery?: string;
  events: TrackEvent[];
  message?: string;
};

export async function trackShipment(input: { orderId?: string; awb?: string }): Promise<TrackResult> {
  if (!shiprocketConfigured()) {
    return {
      configured: false,
      ok: false,
      pending: true,
      status: null,
      events: [],
      message: "Live tracking will appear here once the order is handed to our courier partner.",
    };
  }
  if (!input.orderId && !input.awb) {
    return { configured: true, ok: false, pending: true, status: null, events: [], message: "No shipment has been created for this order yet." };
  }
  const path = input.awb ? `/courier/track/awb/${encodeURIComponent(input.awb)}` : `/courier/track?order_id=${encodeURIComponent(input.orderId || "")}`;
  const res = await request<{
    shipment_track?: Record<string, unknown>[];
    shipment_track_activities?: Record<string, unknown>[];
  }>(path);
  if (!res.ok) {
    return { configured: true, ok: false, pending: false, status: null, events: [], message: res.error };
  }
  const track = res.data.shipment_track?.[0] || {};
  const events = (res.data.shipment_track_activities || [])
    .slice(0, 20)
    .map(entry => ({
      date: String(entry.date || ""),
      activity: String(entry.activity || entry.status || ""),
      ...(entry.location ? { location: String(entry.location) } : {}),
    }))
    .filter(entry => entry.activity);
  return {
    configured: true,
    ok: true,
    pending: false,
    status: track.current_status ? String(track.current_status) : null,
    ...(track.courier_name ? { courier: String(track.courier_name) } : {}),
    ...(track.awb_code ? { awb: String(track.awb_code) } : {}),
    ...(track.edd ? { estimatedDelivery: String(track.edd) } : {}),
    events,
  };
}

// ---------------------------------------------------------------------------
// Webhook verification
// ---------------------------------------------------------------------------

/** Verifies a Shiprocket webhook via HMAC-SHA256 of the raw body, or the shared token in the body. */
export function verifyShiprocketWebhook(raw: string, signature: string | null): boolean {
  const token = process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim();
  if (!token) return false;
  if (signature) {
    const expected = createHmac("sha256", token).update(raw).digest();
    let supplied: Buffer;
    try {
      supplied = Buffer.from(signature.replace(/^sha256=/, ""), "hex");
    } catch {
      supplied = Buffer.alloc(0);
    }
    if (expected.length === supplied.length && timingSafeEqual(expected, supplied)) return true;
  }
  // Shiprocket also supports a static token field in the JSON body.
  try {
    const body = JSON.parse(raw) as { token?: unknown };
    if (typeof body.token === "string") {
      const a = Buffer.from(body.token);
      const b = Buffer.from(token);
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
    }
  } catch {
    /* not JSON */
  }
  return false;
}
