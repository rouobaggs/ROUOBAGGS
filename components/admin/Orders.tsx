"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  Drawer,
  Empty,
  Field,
  Icon,
  Loading,
  Notice,
  SearchBox,
  Stat,
  api,
  dateShort,
  dateTime,
  errorText,
  money,
  statusLabel,
  timeAgo,
  toneForStatus,
  useApi,
} from "@/components/admin/ui";

type OrderItem = {
  productId?: number;
  name: string;
  sku?: string;
  quantity: number;
  unitPrice?: number;
  colour?: string;
};

type Refund = {
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
  amount: number;
  reason: string;
  note?: string;
  requestedAt: string;
  updatedAt: string;
};

type Tracking = { carrier: string; trackingNumber: string; url?: string; updatedAt: string };

type Order = {
  orderNumber: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  status: string;
  paymentStatus: string;
  createdAt?: string;
  paidAt?: string;
  total?: number;
  subtotal?: number;
  shipping?: number;
  discount?: number;
  coupon?: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pin?: string;
  };
  items?: OrderItem[];
  tracking?: Tracking;
  refund?: Refund;
  returnStatus?: string;
  notes?: string;
};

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

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function invoiceHtml(order: Order) {
  const items = order.items || [];
  const subtotal = order.subtotal ?? items.reduce((sum, item) => sum + (item.unitPrice || 0) * item.quantity, 0);
  const total = order.total ?? subtotal;
  const customer = order.customer || {};
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${escapeHtml(order.orderNumber)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #241b17; margin: 0; padding: 34px; font-size: 13px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #241b17; padding-bottom: 16px; }
  h1 { font-family: Georgia, serif; font-weight: 400; letter-spacing: 6px; margin: 0; font-size: 26px; }
  .muted { color: #7d6c62; font-size: 11px; line-height: 1.6; }
  .right { text-align: right; }
  h2 { font-size: 10px; letter-spacing: 1.6px; text-transform: uppercase; color: #7d6c62; margin: 24px 0 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border-bottom: 1px solid #e7dad0; padding: 8px 4px; text-align: left; vertical-align: top; }
  th { font-size: 9px; letter-spacing: 1.2px; text-transform: uppercase; color: #7d6c62; font-weight: 400; }
  .r { text-align: right; }
  .totals { margin-left: auto; width: 280px; margin-top: 14px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .totals .grand { border-top: 1px solid #241b17; margin-top: 6px; padding-top: 8px; font-weight: 700; font-size: 15px; }
  .foot { margin-top: 40px; border-top: 1px solid #e7dad0; padding-top: 12px; }
</style></head><body>
<div class="head">
  <div>
    <h1>ROUO</h1>
    <div class="muted" style="margin-top:8px">Modern handbags<br/>hello@rouo.com</div>
  </div>
  <div class="right">
    <div style="font-size:18px;font-family:Georgia,serif">Invoice</div>
    <div class="muted" style="margin-top:8px">
      ${escapeHtml(order.orderNumber)}<br/>
      ${escapeHtml(dateShort(order.paidAt || order.createdAt))}<br/>
      Payment: ${escapeHtml(statusLabel(order.paymentStatus))}
    </div>
  </div>
</div>
<h2>Billed to</h2>
<div style="line-height:1.6">
  <strong>${escapeHtml(customer.name || "Guest")}</strong><br/>
  ${escapeHtml(customer.address || "")}${customer.address ? "<br/>" : ""}
  ${escapeHtml([customer.city, customer.state, customer.pin].filter(Boolean).join(", "))}<br/>
  ${escapeHtml(customer.email || "")}${customer.phone ? `<br/>${escapeHtml(customer.phone)}` : ""}
</div>
<h2>Items</h2>
<table>
  <thead><tr><th>Item</th><th>Colour</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead>
  <tbody>
    ${items
      .map(
        item => `<tr>
      <td>${escapeHtml(item.name)}${item.sku ? `<div class="muted">${escapeHtml(item.sku)}</div>` : ""}</td>
      <td>${escapeHtml(item.colour || "—")}</td>
      <td class="r">${item.quantity}</td>
      <td class="r">${escapeHtml(money(item.unitPrice || 0))}</td>
      <td class="r">${escapeHtml(money((item.unitPrice || 0) * item.quantity))}</td>
    </tr>`,
      )
      .join("")}
  </tbody>
</table>
<div class="totals">
  <div><span>Subtotal</span><span>${escapeHtml(money(subtotal))}</span></div>
  <div><span>Shipping</span><span>${escapeHtml(money(order.shipping || 0))}</span></div>
  ${order.discount ? `<div><span>Discount${order.coupon ? ` (${escapeHtml(order.coupon)})` : ""}</span><span>-${escapeHtml(money(order.discount))}</span></div>` : ""}
  <div class="grand"><span>Total</span><span>${escapeHtml(money(total))}</span></div>
</div>
<div class="foot muted">
  Taxes included. This invoice is generated from the order record in the ROUO admin panel.
  ${order.gatewayPaymentId ? `<br/>Payment reference: ${escapeHtml(order.gatewayPaymentId)}` : ""}
</div>
</body></html>`;
}

function printInvoice(order: Order) {
  const win = window.open("", "_blank", "width=860,height=920");
  if (!win) {
    window.alert("Allow pop-ups for this site to open the printable invoice.");
    return;
  }
  win.document.write(invoiceHtml(order));
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 350);
}

export default function Orders() {
  const { data, error, loading, reload } = useApi<{ orders: Order[] }>("/api/admin/orders");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [activeNumber, setActiveNumber] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState("");
  const [draftPayment, setDraftPayment] = useState("");
  const [notes, setNotes] = useState("");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundNote, setRefundNote] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const orders = data?.orders || [];
  const order = orders.find(entry => entry.orderNumber === activeNumber) || null;

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders
      .filter(entry => {
        if (status === "progress" && !["CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "OUT FOR DELIVERY"].includes(entry.status)) return false;
        if (status === "returns" && !entry.refund && entry.status !== "RETURNED" && entry.returnStatus !== "REQUESTED") return false;
        if (status && !["progress", "returns"].includes(status) && entry.status !== status) return false;
        if (payment && entry.paymentStatus !== payment) return false;
        if (!term) return true;
        return [entry.orderNumber, entry.customer?.name, entry.customer?.email, entry.customer?.phone, entry.gatewayOrderId]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [orders, query, status, payment]);

  const stats = useMemo(() => {
    const paid = orders.filter(entry => entry.paymentStatus === "PAID");
    return {
      total: orders.length,
      revenue: paid.reduce((sum, entry) => sum + (entry.total || 0), 0),
      progress: orders.filter(entry => ["CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "OUT FOR DELIVERY"].includes(entry.status)).length,
      returns: orders.filter(entry => entry.refund && ["REQUESTED", "APPROVED"].includes(entry.refund.status)).length,
    };
  }, [orders]);

  function openOrder(entry: Order) {
    setActiveNumber(entry.orderNumber);
    setDraftStatus(entry.status);
    setDraftPayment(entry.paymentStatus);
    setNotes(entry.notes || "");
    setCarrier(entry.tracking?.carrier || "");
    setTrackingNumber(entry.tracking?.trackingNumber || "");
    setTrackingUrl(entry.tracking?.url || "");
    setRefundAmount(String(entry.refund?.amount ?? entry.total ?? 0));
    setRefundReason(entry.refund?.reason || "");
    setRefundNote("");
    setNotice("");
  }

  async function patch(body: Record<string, unknown>, message: string) {
    if (!order) return;
    setBusy(true);
    try {
      await api("/api/admin/orders", { method: "PATCH", json: { orderNumber: order.orderNumber, ...body } });
      setNotice(message);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading label="Loading orders" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  const items = order?.items || [];
  const subtotal = order?.subtotal ?? items.reduce((sum, item) => sum + (item.unitPrice || 0) * item.quantity, 0);

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Every change here writes to the order file the storefront tracking page reads. Refunds update the payment
          status and the finance totals.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          {order ? (
            <button type="button" className="adm-btn" onClick={() => printInvoice(order)}>
              <Icon name="printer" size={14} /> Invoice
            </button>
          ) : null}
        </div>
      </div>

      {notice && !order ? <Notice kind="error">{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Orders" value={stats.total} icon="receipt" foot={`${stats.progress} in fulfilment`} />
        <Stat label="Paid revenue" value={money(stats.revenue)} icon="card" foot="Before refunds" />
        <Stat label="Returns" value={stats.returns} icon="clock" foot="Refunds awaiting action" />
        <Stat
          label="Delivered"
          value={orders.filter(entry => entry.status === "DELIVERED").length}
          icon="check"
          foot="Completed deliveries"
        />
      </div>

      <Card
        title="All orders"
        subtitle={`${rows.length} of ${orders.length}`}
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Order, name, email, phone…" />
            <select className="adm-select" value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter status">
              <option value="">Any fulfilment</option>
              <option value="progress">In progress</option>
              <option value="returns">Returns</option>
              {STATUSES.map(value => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
            <select className="adm-select" value={payment} onChange={event => setPayment(event.target.value)} aria-label="Filter payment">
              <option value="">Any payment</option>
              {PAYMENTS.map(value => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
          </div>
        }
      >
        {rows.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th className="adm-hide-sm">Customer</th>
                  <th className="num adm-hide-sm">Items</th>
                  <th className="num">Total</th>
                  <th>Payment</th>
                  <th>Fulfilment</th>
                  <th className="adm-hide-sm">Placed</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(entry => (
                  <tr key={entry.orderNumber}>
                    <td>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{entry.orderNumber}</div>
                      {entry.coupon ? <div className="adm-sub">{entry.coupon}</div> : null}
                      {entry.refund ? (
                        <div className="adm-sub">
                          <Badge tone={entry.refund.status === "COMPLETED" ? "info" : "warn"}>
                            Refund {entry.refund.status.toLowerCase()}
                          </Badge>
                        </div>
                      ) : null}
                    </td>
                    <td className="adm-hide-sm">
                      <div>{entry.customer?.name || "Guest"}</div>
                      <div className="adm-sub">{entry.customer?.email || "—"}</div>
                    </td>
                    <td className="num adm-hide-sm">{(entry.items || []).reduce((sum, item) => sum + item.quantity, 0)}</td>
                    <td className="num">{money(entry.total)}</td>
                    <td>
                      <Badge tone={toneForStatus(entry.paymentStatus)}>{statusLabel(entry.paymentStatus)}</Badge>
                    </td>
                    <td>
                      <Badge tone={toneForStatus(entry.status)}>{statusLabel(entry.status)}</Badge>
                    </td>
                    <td className="adm-hide-sm">{dateShort(entry.createdAt)}</td>
                    <td>
                      <div className="adm-row-actions">
                        <button type="button" className="adm-btn sm ghost" onClick={() => openOrder(entry)}>
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="receipt"
            title={orders.length ? "No orders match" : "No orders yet"}
            text={
              orders.length
                ? "Try clearing the search, fulfilment or payment filter."
                : "Paid checkouts appear here automatically. Test the storefront checkout to create the first order."
            }
          />
        )}
      </Card>

      <Drawer
        open={Boolean(order)}
        title={order?.orderNumber || "Order"}
        subtitle={
          order ? (
            <span className="adm-inline">
              <Badge tone={toneForStatus(order.status)}>{statusLabel(order.status)}</Badge>
              <Badge tone={toneForStatus(order.paymentStatus)}>{statusLabel(order.paymentStatus)}</Badge>
              <span className="adm-mini">{timeAgo(order.createdAt)}</span>
            </span>
          ) : undefined
        }
        onClose={() => setActiveNumber(null)}
        footer={
          order ? (
            <>
              <button type="button" className="adm-btn ghost" onClick={() => printInvoice(order)}>
                <Icon name="printer" size={13} /> Print invoice
              </button>
              <button type="button" className="adm-btn" onClick={() => setActiveNumber(null)}>
                Done
              </button>
            </>
          ) : null
        }
      >
        {order ? (
          <>
            {notice ? <Notice kind={/cannot|failed|valid|approve|exceed|already|only/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

            <Card title="Customer">
              <dl className="adm-kv">
                <dt>Name</dt>
                <dd>{order.customer?.name || "Guest"}</dd>
                <dt>Email</dt>
                <dd>{order.customer?.email || "—"}</dd>
                <dt>Phone</dt>
                <dd>{order.customer?.phone || "—"}</dd>
                <dt>Address</dt>
                <dd>
                  {order.customer?.address || "—"}
                  {order.customer?.city ? (
                    <>
                      <br />
                      {order.customer.city}
                      {order.customer.state ? `, ${order.customer.state}` : ""} {order.customer.pin || ""}
                    </>
                  ) : null}
                </dd>
                <dt>Placed</dt>
                <dd>{dateTime(order.createdAt)}</dd>
                {order.paidAt ? (
                  <>
                    <dt>Paid</dt>
                    <dd>{dateTime(order.paidAt)}</dd>
                  </>
                ) : null}
              </dl>
            </Card>

            <Card title="Items" subtitle={`${items.length} line${items.length === 1 ? "" : "s"}`}>
              {items.length ? (
                <div className="adm-scroll">
                  <table className="adm-table" style={{ minWidth: 360 }}>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th className="num">Qty</th>
                        <th className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, index) => (
                        <tr key={`${item.sku || item.name}-${index}`}>
                          <td>
                            <div>{item.name}</div>
                            <div className="adm-sub">
                              {item.colour || "—"} · {item.sku || "No SKU"}
                            </div>
                          </td>
                          <td className="num">{item.quantity}</td>
                          <td className="num">{money((item.unitPrice || 0) * item.quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="adm-hint" style={{ margin: 0 }}>
                  This order has no stored line items.
                </p>
              )}
              <div className="adm-divider" style={{ margin: "12px 0" }} />
              <dl className="adm-kv">
                <dt>Subtotal</dt>
                <dd>{money(subtotal)}</dd>
                <dt>Shipping</dt>
                <dd>{money(order.shipping || 0)}</dd>
                {order.discount ? (
                  <>
                    <dt>Discount</dt>
                    <dd>
                      -{money(order.discount)} {order.coupon ? `(${order.coupon})` : ""}
                    </dd>
                  </>
                ) : null}
                <dt>
                  <strong>Total</strong>
                </dt>
                <dd>
                  <strong>{money(order.total)}</strong>
                </dd>
                {order.gatewayPaymentId ? (
                  <>
                    <dt>Payment ref</dt>
                    <dd>{order.gatewayPaymentId}</dd>
                  </>
                ) : null}
              </dl>
            </Card>

            <Card title="Fulfilment" subtitle="Status shown on the storefront tracking page">
              <div className="adm-form-grid">
                <Field label="Order status">
                  <select className="adm-select" value={draftStatus} onChange={event => setDraftStatus(event.target.value)}>
                    {STATUSES.map(value => (
                      <option key={value} value={value}>
                        {statusLabel(value)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment status">
                  <select className="adm-select" value={draftPayment} onChange={event => setDraftPayment(event.target.value)}>
                    {PAYMENTS.map(value => (
                      <option key={value} value={value}>
                        {statusLabel(value)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div style={{ marginTop: 10, textAlign: "right" }}>
                <button
                  type="button"
                  className="adm-btn sm"
                  disabled={busy || (draftStatus === order.status && draftPayment === order.paymentStatus)}
                  onClick={() => void patch({ status: draftStatus, paymentStatus: draftPayment }, "Order status saved.")}
                >
                  {busy ? "Saving…" : "Save status"}
                </button>
              </div>
            </Card>

            <Card title="Tracking">
              {order.tracking ? (
                <div className="adm-note" style={{ marginBottom: 10 }}>
                  <strong>{order.tracking.carrier}</strong> · {order.tracking.trackingNumber}
                  {order.tracking.url ? (
                    <>
                      {" "}
                      ·{" "}
                      <a href={order.tracking.url} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
                        Open tracking
                      </a>
                    </>
                  ) : null}
                  <div className="adm-mini" style={{ marginTop: 4 }}>
                    Updated {timeAgo(order.tracking.updatedAt)}
                  </div>
                </div>
              ) : null}
              <div className="adm-form-grid">
                <Field label="Carrier">
                  <input className="adm-input" value={carrier} onChange={event => setCarrier(event.target.value)} placeholder="Delhivery" />
                </Field>
                <Field label="Tracking number">
                  <input className="adm-input" value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)} />
                </Field>
                <Field label="Tracking URL" span hint="Optional">
                  <input className="adm-input" value={trackingUrl} onChange={event => setTrackingUrl(event.target.value)} placeholder="https://…" />
                </Field>
              </div>
              <div className="adm-inline" style={{ marginTop: 10, justifyContent: "flex-end" }}>
                {order.tracking ? (
                  <button type="button" className="adm-btn sm danger" onClick={() => void patch({ tracking: null }, "Tracking cleared.")}>
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  className="adm-btn sm"
                  disabled={busy}
                  onClick={() => void patch({ tracking: { carrier, trackingNumber, url: trackingUrl } }, "Tracking saved.")}
                >
                  Save tracking
                </button>
              </div>
            </Card>

            <Card title="Returns & refunds" subtitle="Refunds count against finance totals when completed">
              {order.refund ? (
                <div className="adm-stack" style={{ gap: 10 }}>
                  <div className="adm-inline">
                    <Badge tone={toneForStatus(order.refund.status)}>{statusLabel(order.refund.status)}</Badge>
                    <span className="adm-mini">{money(order.refund.amount)}</span>
                    <span className="adm-mini adm-right">Requested {dateShort(order.refund.requestedAt)}</span>
                  </div>
                  <div className="adm-note">{order.refund.reason}</div>
                  {order.refund.note ? <div className="adm-hint">{order.refund.note}</div> : null}
                  {order.refund.status === "REQUESTED" ? (
                    <>
                      <div className="adm-form-grid">
                        <Field label="Approve amount (₹)">
                          <input className="adm-input" type="number" value={refundAmount} onChange={event => setRefundAmount(event.target.value)} />
                        </Field>
                        <Field label="Note">
                          <input className="adm-input" value={refundNote} onChange={event => setRefundNote(event.target.value)} placeholder="Optional" />
                        </Field>
                      </div>
                      <div className="adm-inline" style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="adm-btn sm danger"
                          onClick={() => void patch({ refund: { action: "reject", note: refundNote } }, "Refund rejected.")}
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          className="adm-btn sm"
                          onClick={() => void patch({ refund: { action: "approve", amount: Number(refundAmount), note: refundNote } }, "Refund approved.")}
                        >
                          Approve refund
                        </button>
                      </div>
                    </>
                  ) : null}
                  {order.refund.status === "APPROVED" ? (
                    <div style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="adm-btn sm"
                        onClick={() => void patch({ refund: { action: "complete", note: refundNote } }, "Refund completed and payment marked refunded.")}
                      >
                        Mark refund completed
                      </button>
                    </div>
                  ) : null}
                  {order.refund.status === "REJECTED" ? (
                    <p className="adm-hint" style={{ margin: 0 }}>
                      Rejected. You can start a new request below if the return is accepted later.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {!order.refund || order.refund.status === "REJECTED" ? (
                <>
                  <div className="adm-divider" style={{ margin: "12px 0" }} />
                  <div className="adm-form-grid">
                    <Field label="Refund amount (₹)" hint={`Order total ${money(order.total)}`}>
                      <input className="adm-input" type="number" value={refundAmount} onChange={event => setRefundAmount(event.target.value)} />
                    </Field>
                    <Field label="Reason">
                      <input className="adm-input" value={refundReason} onChange={event => setRefundReason(event.target.value)} placeholder="Size exchange / damaged" />
                    </Field>
                  </div>
                  <div style={{ marginTop: 10, textAlign: "right" }}>
                    <button
                      type="button"
                      className="adm-btn sm ghost"
                      disabled={order.paymentStatus !== "PAID"}
                      onClick={() =>
                        void patch(
                          { refund: { action: "request", amount: Number(refundAmount), reason: refundReason || "Customer return" } },
                          "Refund requested.",
                        )
                      }
                    >
                      Start refund request
                    </button>
                    {order.paymentStatus !== "PAID" ? (
                      <div className="adm-hint" style={{ marginTop: 6 }}>
                        Only paid orders can be refunded.
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </Card>

            <Card title="Internal notes">
              <textarea className="adm-textarea" value={notes} onChange={event => setNotes(event.target.value)} placeholder="Packing instructions, customer context…" />
              <div style={{ marginTop: 8, textAlign: "right" }}>
                <button type="button" className="adm-btn sm" onClick={() => void patch({ notes }, "Notes saved.")}>
                  Save notes
                </button>
              </div>
            </Card>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
