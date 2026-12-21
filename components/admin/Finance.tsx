"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  Empty,
  Field,
  Icon,
  Loading,
  Notice,
  SearchBox,
  Stat,
  Toggle,
  api,
  dateShort,
  errorText,
  money,
  statusLabel,
  timeAgo,
  toneForStatus,
  useApi,
} from "@/components/admin/ui";

type Transaction = {
  orderNumber: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  createdAt?: string;
  paidAt?: string;
  status: string;
  paymentStatus: string;
  customer: { name: string; email: string };
  subtotal: number;
  shipping: number;
  discount: number;
  coupon?: string;
  total: number;
  collected: number;
  refunded: number;
  refund?: { status: string; amount: number; reason: string; requestedAt: string };
};

type RefundRow = {
  orderNumber: string;
  customer: { name: string; email: string };
  total: number;
  refund?: { status: string; amount: number; reason: string; requestedAt: string; note?: string };
};

type Payload = {
  summary: {
    collected: number;
    refunded: number;
    net: number;
    discountGiven: number;
    commission: number;
    orders: number;
    averageOrder: number;
    pendingRefundValue: number;
  };
  refundQueue: RefundRow[];
  transactions: Transaction[];
  settings: { gatewayEnabled: boolean; codEnabled: boolean; commissionPercent: number; refundWindowDays: number };
  gateway: { configured: boolean; mode: "live" | "test" | "none" };
};

const PAYMENTS = ["PENDING", "PAID", "FAILED", "REFUNDED"];

const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export default function Finance({ onNavigate }: { onNavigate: (id: string) => void }) {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/finance");
  const [tab, setTab] = useState<"transactions" | "refunds" | "settings">("transactions");
  const [query, setQuery] = useState("");
  const [payment, setPayment] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [gatewayEnabled, setGatewayEnabled] = useState<boolean | null>(null);
  const [codEnabled, setCodEnabled] = useState<boolean | null>(null);
  const [commission, setCommission] = useState<string | null>(null);
  const [refundWindow, setRefundWindow] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const summary = data?.summary;
  const transactions = data?.transactions || [];
  const settings = data?.settings;
  const gateway = data?.gateway;

  const form = {
    gatewayEnabled: gatewayEnabled ?? settings?.gatewayEnabled ?? true,
    codEnabled: codEnabled ?? settings?.codEnabled ?? false,
    commissionPercent: commission ?? String(settings?.commissionPercent ?? 0),
    refundWindowDays: refundWindow ?? String(settings?.refundWindowDays ?? 7),
  };

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return transactions.filter(entry => {
      if (payment && entry.paymentStatus !== payment) return false;
      if (!term) return true;
      return [entry.orderNumber, entry.customer.name, entry.customer.email, entry.coupon, entry.gatewayPaymentId]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [transactions, query, payment]);

  const byMethod = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of transactions) counts[entry.paymentStatus] = (counts[entry.paymentStatus] || 0) + 1;
    return counts;
  }, [transactions]);

  async function saveSettings() {
    setBusy(true);
    try {
      await api("/api/admin/finance", {
        method: "PATCH",
        json: {
          gatewayEnabled: form.gatewayEnabled,
          codEnabled: form.codEnabled,
          commissionPercent: Number(form.commissionPercent),
          refundWindowDays: Number(form.refundWindowDays),
        },
      });
      setGatewayEnabled(null);
      setCodEnabled(null);
      setCommission(null);
      setRefundWindow(null);
      setNotice("Payment settings saved. Commission on the dashboard updates immediately.");
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function refundAction(row: RefundRow, action: "approve" | "reject" | "complete") {
    const entered = Number(amounts[row.orderNumber] ?? row.refund?.amount ?? row.total);
    try {
      await api("/api/admin/orders", {
        method: "PATCH",
        json: {
          orderNumber: row.orderNumber,
          refund: { action, ...(action === "approve" ? { amount: entered } : {}) },
        },
      });
      setNotice(
        action === "complete"
          ? `Refund for ${row.orderNumber} completed. Payment status is now Refunded.`
          : `Refund for ${row.orderNumber} ${action === "approve" ? "approved" : "rejected"}.`,
      );
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  function exportCsv() {
    const header = ["Order", "Date", "Customer", "Email", "Fulfilment", "Payment", "Subtotal", "Shipping", "Discount", "Coupon", "Total", "Collected", "Refunded"];
    const body = rows.map(entry => [
      entry.orderNumber,
      entry.createdAt ? new Date(entry.createdAt).toISOString() : "",
      entry.customer.name,
      entry.customer.email,
      entry.status,
      entry.paymentStatus,
      entry.subtotal,
      entry.shipping,
      entry.discount,
      entry.coupon || "",
      entry.total,
      entry.collected,
      entry.refunded,
    ]);
    const csv = [header, ...body].map(line => line.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rouo-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`${rows.length} transaction${rows.length === 1 ? "" : "s"} exported as CSV.`);
  }

  if (loading && !data) return <Loading label="Loading transactions" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Every figure is computed from stored orders. Refunds are handled in the queue below or from the order drawer,
          and both write to the same record.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={exportCsv} disabled={!rows.length}>
            <Icon name="download" size={14} /> Export CSV
          </button>
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/failed|error|cannot|valid|exceed|approve|already|only/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Net revenue" value={money(summary?.net || 0)} icon="card" foot={`${money(summary?.collected || 0)} collected · ${money(summary?.refunded || 0)} refunded`} />
        <Stat label="Commission" value={money(summary?.commission || 0)} icon="tag" foot={`${settings?.commissionPercent ?? 0}% of net revenue`} />
        <Stat label="Paid orders" value={summary?.orders || 0} icon="receipt" foot={`Average ${money(summary?.averageOrder || 0)}`} />
        <Stat label="Pending refunds" value={money(summary?.pendingRefundValue || 0)} icon="clock" foot={`${data?.refundQueue.length || 0} in the queue`} />
      </div>

      <div className="adm-toolbar">
        <div className="adm-tabs">
          <button type="button" className={`adm-tab ${tab === "transactions" ? "is-active" : ""}`} onClick={() => setTab("transactions")}>
            Transactions
          </button>
          <button type="button" className={`adm-tab ${tab === "refunds" ? "is-active" : ""}`} onClick={() => setTab("refunds")}>
            Refunds ({data?.refundQueue.length || 0})
          </button>
          <button type="button" className={`adm-tab ${tab === "settings" ? "is-active" : ""}`} onClick={() => setTab("settings")}>
            Gateway & commission
          </button>
        </div>
      </div>

      {tab === "transactions" ? (
        <Card
          title="Transactions"
          subtitle={`${rows.length} of ${transactions.length} · ${byMethod.PAID || 0} paid, ${byMethod.REFUNDED || 0} refunded, ${byMethod.FAILED || 0} failed`}
          tools={
            <div className="adm-inline">
              <SearchBox value={query} onChange={setQuery} placeholder="Order, customer, payment ref…" />
              <select className="adm-select" value={payment} onChange={event => setPayment(event.target.value)} aria-label="Filter payment status">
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
                    <th className="num">Total</th>
                    <th className="num adm-hide-sm">Discount</th>
                    <th className="num">Collected</th>
                    <th>Payment</th>
                    <th className="adm-hide-sm">Placed</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(entry => (
                    <tr key={entry.orderNumber}>
                      <td>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{entry.orderNumber}</div>
                        <div className="adm-sub">{entry.gatewayPaymentId || entry.gatewayOrderId || "No gateway reference"}</div>
                      </td>
                      <td className="adm-hide-sm">
                        <div>{entry.customer.name}</div>
                        <div className="adm-sub">{entry.customer.email}</div>
                      </td>
                      <td className="num">{money(entry.total)}</td>
                      <td className="num adm-hide-sm">
                        {entry.discount ? (
                          <>
                            <div>{money(entry.discount)}</div>
                            {entry.coupon ? <div className="adm-sub">{entry.coupon}</div> : null}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num">
                        <div>{money(entry.collected)}</div>
                        {entry.refunded ? <div className="adm-sub">−{money(entry.refunded)}</div> : null}
                      </td>
                      <td>
                        <Badge tone={toneForStatus(entry.paymentStatus)}>{statusLabel(entry.paymentStatus)}</Badge>
                      </td>
                      <td className="adm-hide-sm">{dateShort(entry.createdAt)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="adm-btn sm ghost" onClick={() => onNavigate("orders")}>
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
              icon="card"
              title={transactions.length ? "No transactions match" : "No payments yet"}
              text={
                transactions.length
                  ? "Clear the search or payment filter."
                  : "A transaction appears as soon as a checkout creates an order, before the payment is confirmed."
              }
            />
          )}
        </Card>
      ) : null}

      {tab === "refunds" ? (
        <Card title="Refund queue" subtitle="Approved refunds are completed here; completing marks the payment Refunded">
          {data?.refundQueue.length ? (
            <div className="adm-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th className="adm-hide-sm">Customer</th>
                    <th className="num">Order total</th>
                    <th>Reason</th>
                    <th className="num">Refund</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {data.refundQueue.map(row => (
                    <tr key={row.orderNumber}>
                      <td>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{row.orderNumber}</div>
                        <div className="adm-sub">Requested {timeAgo(row.refund?.requestedAt)}</div>
                      </td>
                      <td className="adm-hide-sm">
                        <div>{row.customer.name}</div>
                        <div className="adm-sub">{row.customer.email}</div>
                      </td>
                      <td className="num">{money(row.total)}</td>
                      <td style={{ maxWidth: 220 }}>{row.refund?.reason || "Customer return"}</td>
                      <td className="num">
                        {row.refund?.status === "APPROVED" ? (
                          money(row.refund.amount)
                        ) : (
                          <input
                            className="adm-input"
                            style={{ width: 110, textAlign: "right" }}
                            type="number"
                            min="1"
                            max={row.total}
                            value={amounts[row.orderNumber] ?? String(row.refund?.amount ?? row.total)}
                            onChange={event => setAmounts(current => ({ ...current, [row.orderNumber]: event.target.value }))}
                            aria-label={`Refund amount for ${row.orderNumber}`}
                          />
                        )}
                      </td>
                      <td>
                        <Badge tone={toneForStatus(row.refund?.status)}>{statusLabel(row.refund?.status)}</Badge>
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          {row.refund?.status === "REQUESTED" ? (
                            <>
                              <button type="button" className="adm-btn sm danger" onClick={() => void refundAction(row, "reject")}>
                                Reject
                              </button>
                              <button type="button" className="adm-btn sm" onClick={() => void refundAction(row, "approve")}>
                                Approve
                              </button>
                            </>
                          ) : (
                            <button type="button" className="adm-btn sm" onClick={() => void refundAction(row, "complete")}>
                              Complete refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon="check"
              title="No refunds waiting"
              text="Start a refund from the Orders module. Requests and approvals appear here."
              action={
                <button type="button" className="adm-btn" onClick={() => onNavigate("orders")}>
                  Open orders
                </button>
              }
            />
          )}
        </Card>
      ) : null}

      {tab === "settings" ? (
        <div className="adm-grid-2">
          <Card title="Payment gateway" subtitle="Status only — keys stay in the server environment">
            <div className="adm-inline" style={{ marginBottom: 14 }}>
              <Badge tone={gateway?.configured ? "good" : "bad"}>
                {gateway?.configured ? `Razorpay ${gateway.mode} keys detected` : "Razorpay keys missing"}
              </Badge>
              <span className="adm-mini">{gateway?.configured ? "Checkout can open the payment sheet." : "Checkout returns 503 until keys are added."}</span>
            </div>
            <div className="adm-stack" style={{ gap: 12 }}>
              <Toggle
                checked={form.gatewayEnabled}
                onChange={setGatewayEnabled}
                label={form.gatewayEnabled ? "Online payment offered at checkout" : "Online payment hidden"}
              />
              <Toggle checked={form.codEnabled} onChange={setCodEnabled} label={form.codEnabled ? "Cash on delivery offered" : "Cash on delivery off"} />
            </div>
            <div className="adm-note" style={{ marginTop: 14 }}>
              Keys are read from <code>RAZORPAY_KEY_ID</code> and <code>RAZORPAY_KEY_SECRET</code> on the server. They are
              never shown in the panel or sent to a browser.
            </div>
          </Card>

          <Card title="Commission & refunds" subtitle="Used across finance reporting and seller payouts">
            <div className="adm-form-grid">
              <Field label="Platform commission (%)" hint="Applied to net revenue.">
                <input
                  className="adm-input"
                  type="number"
                  min="0"
                  max="50"
                  value={form.commissionPercent}
                  onChange={event => setCommission(event.target.value)}
                />
              </Field>
              <Field label="Refund window (days)" hint="Shown to support when judging a return.">
                <input
                  className="adm-input"
                  type="number"
                  min="0"
                  max="90"
                  value={form.refundWindowDays}
                  onChange={event => setRefundWindow}
                />
              </Field>
            </div>
            <div className="adm-inline" style={{ marginTop: 14 }}>
              <span className="adm-mini">
                At {form.commissionPercent || 0}%, the current net revenue earns{" "}
                {money(Math.round(((summary?.net || 0) * (Number(form.commissionPercent) || 0)) / 100))}.
              </span>
              <button type="button" className="adm-btn" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => void saveSettings()}>
                {busy ? "Saving…" : "Save settings"}
              </button>
            </div>
          </Card>

          <Card title="A quick word on taxes" subtitle="What this panel does and does not calculate">
            <p className="adm-hint" style={{ margin: 0, lineHeight: 1.7 }}>
              Order totals include tax as charged by the payment gateway, but this panel does not split GST from the
              product price. Export the transactions CSV for your accountant or connect your accounting tool to the
              Razorpay dashboard for tax-ready statements.
            </p>
          </Card>
        </div>
      ) : null}
    </>
  );
}
