"use client";

import { useState } from "react";
import { Header, Footer } from "@/components/Storefront";

type Order = {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  total?: number;
  createdAt?: string;
  customer?: { name?: string; city?: string };
  items?: { name?: string; quantity?: number }[];
  shipment?: { status?: string; courier?: string; awb?: string; trackingUrl?: string; mock?: boolean };
};

type Tracking = {
  found?: boolean;
  shipment?: { status?: string; mock?: boolean; courier?: string | null; awb?: string | null; trackingUrl?: string | null; lastEvent?: string | null; lastEventAt?: string | null } | null;
  tracking?: { configured: boolean; pending: boolean; status: string | null; estimatedDelivery: string | null; events: { date: string; activity: string; location?: string }[]; message: string | null };
};

type PincodeResult = {
  configured: boolean;
  mock: boolean;
  pincode: string;
  serviceable: boolean;
  estimatedDays: number | null;
  couriers: { name: string; rate: number; estimatedDays: number | null }[];
  message?: string;
};

export default function Tracking() {
  const [value, setValue] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [pin, setPin] = useState("");
  const [pinResult, setPinResult] = useState<PincodeResult | null>(null);
  const [pinError, setPinError] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setOrder(null);
    setTracking(null);
    try {
      const res = await fetch(`/api/orders?number=${encodeURIComponent(value.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Order not found.");
        return;
      }
      setOrder(data.order);
      // Shipment progress is optional: a failure here never hides the order.
      fetch(`/api/shipping/track/${encodeURIComponent(data.order.orderNumber)}`)
        .then(response => (response.ok ? response.json() : null))
        .then(payload => {
          if (payload) setTracking(payload);
        })
        .catch(() => undefined);
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function checkPin(event: React.FormEvent) {
    event.preventDefault();
    setPinBusy(true);
    setPinError("");
    setPinResult(null);
    try {
      const res = await fetch("/api/shipping/check-pincode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pincode: pin.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setPinError(data.error || "Could not check that pincode. Try again.");
      else setPinResult(data);
    } catch {
      setPinError("Could not reach the server. Please try again.");
    } finally {
      setPinBusy(false);
    }
  }

  const shipment = tracking?.shipment;
  const live = tracking?.tracking;

  return (
    <>
      <Header />
      <main className="inner-page" style={{ maxWidth: 760 }}>
        <p className="eyebrow">ORDER SUPPORT</p>
        <h1>Track your order</h1>
        <p>Enter the order number from your confirmation (it starts with RO-) to see payment status and delivery progress.</p>

        <form onSubmit={submit} style={{ maxWidth: 560, margin: "35px auto", display: "flex" }}>
          <input
            value={value}
            onChange={event => setValue(event.target.value)}
            placeholder="Order number (e.g. RO-XXXX)"
            aria-label="Order number"
            required
            style={{ height: 52, flex: 1, minWidth: 0, border: "1px solid #dfd0c7", padding: "0 16px" }}
          />
          <button className="button" disabled={busy} style={{ margin: 0, borderLeft: 0, background: "#251d1a", color: "white" }}>
            {busy ? "Looking up…" : "Track"}
          </button>
        </form>
        {error && <p role="alert" className="form-message">{error}</p>}

        {order && (
          <div className="simple-card" style={{ maxWidth: 560, margin: "24px auto", textAlign: "left" }}>
            <p>ORDER {order.orderNumber}</p>
            <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 15 }}>
              Status: <strong>{order.status.replace(/_/g, " ").toLowerCase()}</strong>
            </p>
            <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}>
              Payment: {order.paymentStatus}
              {order.total ? ` · ₹${order.total.toLocaleString("en-IN")}` : ""}
            </p>
            {order.items && (
              <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}>
                {order.items.map(item => `${item.name} ×${item.quantity}`).join(", ")}
              </p>
            )}
            {order.createdAt && (
              <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 13 }}>
                Placed {new Date(order.createdAt).toLocaleDateString("en-IN")}
              </p>
            )}

            {(shipment || live) && (
              <div style={{ borderTop: "1px solid #dfd0c7", marginTop: 16, paddingTop: 14 }}>
                <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}>
                  <strong>Delivery</strong>
                </p>
                {live?.status && (
                  <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}>
                    Courier status: <strong>{live.status}</strong>
                  </p>
                )}
                {(shipment?.courier || shipment?.awb) && (
                  <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 13 }}>
                    {[shipment?.courier, shipment?.awb ? `AWB ${shipment.awb}` : null].filter(Boolean).join(" · ")}
                  </p>
                )}
                {shipment?.lastEvent && (
                  <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 13 }}>
                    Latest update: {shipment.lastEvent}
                  </p>
                )}
                {live?.events && live.events.length > 0 && (
                  <ul style={{ textAlign: "left", paddingLeft: 18, margin: "10px 0 0", fontSize: 13, color: "#786b64", lineHeight: 1.7 }}>
                    {live.events.map((entry, index) => (
                      <li key={`${entry.date}-${index}`}>
                        {entry.activity}
                        {entry.date ? ` · ${entry.date}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                {!live?.status && (live?.message || shipment?.mock) && (
                  <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 13, color: "#786b64" }}>
                    {live?.message || "Your parcel is being prepared. Tracking updates will appear here once it is handed to the courier."}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="simple-card" style={{ maxWidth: 560, margin: "24px auto", textAlign: "left" }}>
          <p>DELIVERY ESTIMATE</p>
          <p style={{ textTransform: "none", letterSpacing: 0, fontSize: 14, color: "#786b64", lineHeight: 1.6 }}>
            Check whether we deliver to your pincode and get an estimated delivery time.
          </p>
          <form onSubmit={checkPin} style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <input
              value={pin}
              onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6-digit pincode"
              inputMode="numeric"
              aria-label="Delivery pincode"
              required
              style={{ height: 46, flex: 1, minWidth: 0, border: "1px solid #dfd0c7", padding: "0 14px" }}
            />
            <button className="button outline" disabled={pinBusy || pin.length !== 6} style={{ margin: 0 }}>
              {pinBusy ? "Checking…" : "Check"}
            </button>
          </form>
          {pinError && <p role="alert" className="form-message">{pinError}</p>}
          {pinResult && (
            <div style={{ marginTop: 12, fontSize: 13, color: "#5c4e47", lineHeight: 1.7 }}>
              {pinResult.serviceable ? (
                <p style={{ margin: 0 }}>
                  <strong style={{ textTransform: "none", letterSpacing: 0, fontSize: 14 }}>
                    {pinResult.estimatedDays ? `About ${pinResult.estimatedDays} business day${pinResult.estimatedDays === 1 ? "" : "s"}` : "Deliverable"}
                  </strong>
                  {pinResult.mock ? " (demo estimate — live courier rates are not connected yet)" : ""}
                </p>
              ) : null}
              {pinResult.message && <p style={{ margin: "6px 0 0" }}>{pinResult.message}</p>}
              {pinResult.couriers.length > 0 && (
                <ul style={{ paddingLeft: 18, margin: "8px 0 0" }}>
                  {pinResult.couriers.slice(0, 3).map(courier => (
                    <li key={courier.name}>
                      {courier.name}
                      {courier.estimatedDays ? ` · ${courier.estimatedDays} days` : ""}
                      {courier.rate ? ` · ₹${courier.rate.toLocaleString("en-IN")}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
