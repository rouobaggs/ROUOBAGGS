"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  Drawer,
  Empty,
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

type Customer = {
  email: string;
  name: string;
  phone: string;
  city: string;
  state: string;
  orders: number;
  paidOrders: number;
  totalSpent: number;
  firstOrderAt: string;
  lastOrderAt: string;
  registered: boolean;
  blocked: boolean;
  userId?: string;
  lastOrderNumber?: string;
};

type Payload = {
  customers: Customer[];
  total: number;
  repeatCustomers: number;
  totalRevenue: number;
  registered: number;
  blocked: number;
};

type HistoryOrder = {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  total?: number;
  createdAt?: string;
  items?: { name: string; quantity: number }[];
};

export default function Customers() {
  const { data, error, loading, reload } = useApi<Payload>("/api/customers");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("spend");
  const [activeEmail, setActiveEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const detail = useApi<{ customer: Customer; orders: HistoryOrder[] }>(
    activeEmail ? `/api/customers?email=${encodeURIComponent(activeEmail)}` : null,
  );

  const customers = data?.customers || [];

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = customers.filter(customer => {
      if (filter === "registered" && !customer.registered) return false;
      if (filter === "guest" && customer.registered) return false;
      if (filter === "blocked" && !customer.blocked) return false;
      if (filter === "repeat" && customer.orders < 2) return false;
      if (!term) return true;
      return [customer.name, customer.email, customer.phone, customer.city].join(" ").toLowerCase().includes(term);
    });
    return list.sort((a, b) => {
      if (sort === "newest") return new Date(b.lastOrderAt || 0).getTime() - new Date(a.lastOrderAt || 0).getTime();
      if (sort === "orders") return b.orders - a.orders;
      if (sort === "name") return a.name.localeCompare(b.name);
      return b.totalSpent - a.totalSpent;
    });
  }, [customers, query, filter, sort]);

  const selected = detail.data?.customer || customers.find(customer => customer.email === activeEmail) || null;

  async function setBlocked(target: Customer, blocked: boolean) {
    if (!window.confirm(`${blocked ? "Block" : "Unblock"} ${target.name} (${target.email})?`)) return;
    setBusy(true);
    try {
      await api("/api/customers", { method: "PATCH", json: { email: target.email, blocked } });
      setNotice(`${target.name} ${blocked ? "blocked. Their session stops working immediately." : "unblocked and can sign in again."}`);
      await reload();
      await detail.reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading label="Loading customers" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Every customer comes from a real order or account. Blocking an account revokes its access on the next request;
          guest checkouts cannot be blocked because they have no account.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/failed|error|cannot|no account/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Customers" value={data?.total || 0} icon="users" foot={`${data?.registered || 0} with accounts`} />
        <Stat label="Repeat buyers" value={data?.repeatCustomers || 0} icon="refresh" foot="More than one order" />
        <Stat label="Lifetime revenue" value={money(data?.totalRevenue || 0)} icon="card" foot="Paid orders only" />
        <Stat label="Blocked" value={data?.blocked || 0} icon="ban" foot="Cannot sign in" />
      </div>

      <Card
        title="Customer directory"
        subtitle={`${rows.length} of ${customers.length}`}
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Name, email, phone, city…" />
            <select className="adm-select" value={filter} onChange={event => setFilter(event.target.value)} aria-label="Filter customers">
              <option value="">Everyone</option>
              <option value="registered">Registered</option>
              <option value="guest">Guests</option>
              <option value="repeat">Repeat buyers</option>
              <option value="blocked">Blocked</option>
            </select>
            <select className="adm-select" value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort customers">
              <option value="spend">Top spenders</option>
              <option value="orders">Most orders</option>
              <option value="newest">Recent activity</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        }
      >
        {rows.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="adm-hide-sm">Location</th>
                  <th className="num">Orders</th>
                  <th className="num">Lifetime spend</th>
                  <th className="adm-hide-sm">Last order</th>
                  <th>Account</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(customer => (
                  <tr key={customer.email}>
                    <td>
                      <div className="adm-product-cell">
                        <span className="adm-avatar" style={{ width: 32, height: 32, fontSize: 12 }}>
                          {(customer.name || "R")[0]?.toUpperCase()}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="adm-product-name">{customer.name}</div>
                          <div className="adm-product-meta">{customer.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="adm-hide-sm">{[customer.city, customer.state].filter(Boolean).join(", ") || "—"}</td>
                    <td className="num">
                      <div>{customer.orders}</div>
                      {customer.orders > customer.paidOrders ? <div className="adm-sub">{customer.orders - customer.paidOrders} unpaid</div> : null}
                    </td>
                    <td className="num">{money(customer.totalSpent)}</td>
                    <td className="adm-hide-sm">{customer.lastOrderAt ? timeAgo(customer.lastOrderAt) : "—"}</td>
                    <td>
                      <div className="adm-pill-row">
                        <Badge tone={customer.registered ? "info" : "neutral"}>{customer.registered ? "Registered" : "Guest"}</Badge>
                        {customer.blocked ? <Badge tone="bad">Blocked</Badge> : null}
                      </div>
                    </td>
                    <td>
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          className="adm-btn sm ghost"
                          onClick={() => {
                            setActiveEmail(customer.email);
                            setNotice("");
                          }}
                        >
                          View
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
            icon="users"
            title={customers.length ? "No customers match" : "No customers yet"}
            text={
              customers.length
                ? "Clear the search or account filter."
                : "Customers appear here after their first order or when they create an account."
            }
          />
        )}
      </Card>

      <Drawer
        open={Boolean(activeEmail)}
        title={selected?.name || "Customer"}
        subtitle={selected?.email}
        onClose={() => setActiveEmail(null)}
        footer={
          selected ? (
            <>
              <button
                type="button"
                className={`adm-btn ${selected.blocked ? "" : "danger"}`}
                disabled={!selected.registered || busy}
                onClick={() => void setBlocked(selected, !selected.blocked)}
              >
                <Icon name={selected.blocked ? "check" : "ban"} size={13} />
                {selected.blocked ? "Unblock account" : "Block account"}
              </button>
              <button type="button" className="adm-btn ghost" onClick={() => setActiveEmail(null)}>
                Close
              </button>
            </>
          ) : null
        }
      >
        {notice ? <Notice kind={/failed|error|cannot|no account/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}
        {detail.loading && !detail.data ? <Loading label="Loading history" /> : null}
        {detail.error ? <Notice kind="error">{detail.error}</Notice> : null}

        {selected ? (
          <>
            <div className="adm-inline">
              <Badge tone={selected.registered ? "info" : "neutral"}>{selected.registered ? "Registered account" : "Guest checkout"}</Badge>
              {selected.blocked ? <Badge tone="bad">Blocked</Badge> : null}
              <span className="adm-mini">First seen {dateShort(selected.firstOrderAt)}</span>
            </div>

            <Card title="Profile">
              <dl className="adm-kv">
                <dt>Name</dt>
                <dd>{selected.name}</dd>
                <dt>Email</dt>
                <dd>{selected.email}</dd>
                <dt>Phone</dt>
                <dd>{selected.phone || "—"}</dd>
                <dt>Location</dt>
                <dd>{[selected.city, selected.state].filter(Boolean).join(", ") || "—"}</dd>
                <dt>Last order</dt>
                <dd>{selected.lastOrderNumber ? `${selected.lastOrderNumber} · ${dateTime(selected.lastOrderAt)}` : "—"}</dd>
              </dl>
            </Card>

            <div className="adm-stats" style={{ margin: 0 }}>
              <Stat label="Orders" value={selected.orders} icon="receipt" />
              <Stat label="Paid" value={selected.paidOrders} icon="check" />
              <Stat label="Lifetime spend" value={money(selected.totalSpent)} icon="card" />
            </div>

            <Card title="Order history" subtitle={`${detail.data?.orders.length || 0} orders`}>
              {detail.data?.orders.length ? (
                <div className="adm-scroll">
                  <table className="adm-table" style={{ minWidth: 380 }}>
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Status</th>
                        <th className="num">Total</th>
                        <th className="hidden-sm">Placed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.data.orders.map(entry => (
                        <tr key={entry.orderNumber}>
                          <td>
                            <div style={{ fontSize: 11.5 }}>{entry.orderNumber}</div>
                            <div className="adm-sub">
                              {(entry.items || []).reduce((sum, item) => sum + item.quantity, 0)} items
                            </div>
                          </td>
                          <td>
                            <Badge tone={toneForStatus(entry.status)}>{statusLabel(entry.status)}</Badge>
                          </td>
                          <td className="num">{money(entry.total)}</td>
                          <td>{dateShort(entry.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : detail.loading ? (
                <p className="adm-hint" style={{ margin: 0 }}>
                  Loading…
                </p>
              ) : (
                <p className="adm-hint" style={{ margin: 0 }}>
                  No orders recorded for this customer yet.
                </p>
              )}
            </Card>

            {!selected.registered ? (
              <div className="adm-note">
                Guest checkout: there is no account to block. The order history stays available for support and
                reconciliation.
              </div>
            ) : (
              <div className="adm-note">
                Blocking revokes the customer&apos;s session immediately and prevents future sign-ins. Their orders and
                history are kept.
              </div>
            )}
          </>
        ) : null}
      </Drawer>
    </>
  );
}
