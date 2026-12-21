"use client";

import { useState } from "react";
import {
  Badge,
  Card,
  Icon,
  Loading,
  Notice,
  Segmented,
  Stat,
  compact,
  dateTime,
  money,
  statusLabel,
  timeAgo,
  toneForStatus,
  useApi,
} from "@/components/admin/ui";

type Point = { label: string; revenue: number; orders: number };

type Overview = {
  generatedAt: string;
  stats: {
    revenue: number;
    gross: number;
    refunds: number;
    orders: number;
    paidOrders: number;
    pendingOrders: number;
    customers: number;
    products: number;
    liveProducts: number;
    sellers: number;
    pendingSellers: number;
    lowStock: number;
    outOfStock: number;
    openMessages: number;
    averageOrder: number;
    revenueToday: number;
    revenueMonth: number;
    commission: number;
    searchCount: number;
    searchToday: number;
  };
  series: { daily: Point[]; weekly: Point[]; monthly: Point[] };
  recentOrders: {
    orderNumber: string;
    status: string;
    paymentStatus: string;
    total?: number;
    createdAt?: string;
    customer?: { name?: string; email?: string };
  }[];
  recentCustomers: { name: string; email: string; createdAt: string }[];
  topProducts: { name: string; units: number; revenue: number }[];
  categorySplit: { name: string; value: number }[];
  lowStock: { id: number; name: string; stock: number; category: string }[];
  search: { configured: boolean; threshold: number; recent: { at: string; ok: boolean; matches: number; topScore: number }[] };
};

const PALETTE = ["#b97767", "#d9a993", "#b08d57", "#7d6c62", "#c9a88f", "#8a6f5e", "#e0c3ad"];

function niceMax(value: number) {
  if (value <= 0) return 1000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const step = magnitude / 2;
  return Math.ceil(value / step) * step;
}

function RevenueChart({ points }: { points: Point[] }) {
  const width = 760;
  const height = 260;
  const pad = { left: 54, right: 16, top: 16, bottom: 30 };
  const max = niceMax(Math.max(...points.map(point => point.revenue), 0));
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const x = (index: number) => pad.left + (index * plotW) / Math.max(points.length - 1, 1);
  const y = (value: number) => pad.top + plotH - (value / max) * plotH;
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.revenue).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)},${pad.top + plotH} L${pad.left},${pad.top + plotH} Z`;
  const labelEvery = Math.ceil(points.length / 7);
  const hasRevenue = points.some(point => point.revenue > 0);

  return (
    <>
      {!hasRevenue ? (
        <div className="adm-chart-empty">
          No paid orders in this period yet. The chart fills in as orders are paid.
        </div>
      ) : (
        <svg className="adm-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue over time">
          <defs>
            <linearGradient id="admArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b97767" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#b97767" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <g className="grid">
            {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
              const value = max * ratio;
              return (
                <g key={ratio}>
                  <line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} />
                  <text x={pad.left - 9} y={y(value) + 3} textAnchor="end">
                    {compact(value)}
                  </text>
                </g>
              );
            })}
          </g>
          <path className="area" d={area} />
          <path className="line" d={line} />
          {points.map((point, index) => (
            <g key={`${point.label}-${index}`}>
              <circle className="dot" cx={x(index)} cy={y(point.revenue)} r={points.length > 10 ? 2.6 : 3.4}>
                <title>{`${point.label}: ${money(point.revenue)} · ${point.orders} order${point.orders === 1 ? "" : "s"}`}</title>
              </circle>
              {index % labelEvery === 0 || index === points.length - 1 ? (
                <text x={x(index)} y={height - 9} textAnchor="middle">
                  {point.label}
                </text>
              ) : null}
            </g>
          ))}
        </svg>
      )}
    </>
  );
}

function Donut({ rows }: { rows: { name: string; value: number }[] }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!total) return <div className="adm-chart-empty">No catalogue data yet.</div>;
  // Accumulating without reassigning a variable after render keeps this pure.
  const stops = rows
    .reduce<{ cursor: number; list: string[] }>(
      (acc, row, index) => {
        const start = (acc.cursor / total) * 100;
        const end = ((acc.cursor + row.value) / total) * 100;
        return {
          cursor: acc.cursor + row.value,
          list: [...acc.list, `${PALETTE[index % PALETTE.length]} ${start}% ${end}%`],
        };
      },
      { cursor: 0, list: [] },
    )
    .list;

  return (
    <div className="adm-donut-wrap">
      <div className="adm-donut" style={{ background: `conic-gradient(${stops.join(",")})` }}>
        <div className="adm-donut-centre">
          {rows.length}
          <span>categories</span>
        </div>
      </div>
      <ul className="adm-legend">
        {rows.slice(0, 6).map((row, index) => (
          <li key={row.name}>
            <span className="dot" style={{ background: PALETTE[index % PALETTE.length] }} />
            {row.name}
            <span className="val">{Math.round((row.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Overview({ onNavigate }: { onNavigate: (id: string) => void }) {
  const { data, error, loading, reload } = useApi<Overview>("/api/admin/overview");
  const [range, setRange] = useState<"daily" | "weekly" | "monthly">("daily");

  if (loading && !data) return <Loading label="Reading live store data" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;
  if (!data) return null;

  const { stats } = data;
  const points = data.series[range];
  const periodTotal = points.reduce((sum, point) => sum + point.revenue, 0);
  const maxProduct = Math.max(...data.topProducts.map(product => product.revenue), 1);

  return (
    <>
      <div className="adm-page-head">
        <div>
          <p className="adm-page-desc" style={{ margin: 0 }}>
            Live figures from your orders, customers, catalogue and sellers. Refreshed {timeAgo(data.generatedAt)}.
          </p>
        </div>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button type="button" className="adm-btn" onClick={() => onNavigate("products")}>
            <Icon name="plus" size={14} /> Add a product
          </button>
        </div>
      </div>

      {error ? <Notice kind="error">{error}</Notice> : null}

      <div className="adm-stats">
        <Stat
          label="Net revenue"
          value={money(stats.revenue)}
          icon="card"
          foot={
            <>
              <span className="adm-delta up">{money(stats.revenueToday)}</span> today · {money(stats.revenueMonth)} this month
            </>
          }
        />
        <Stat
          label="Orders"
          value={stats.orders.toLocaleString("en-IN")}
          icon="receipt"
          foot={`${stats.paidOrders} paid · ${stats.pendingOrders} in progress`}
        />
        <Stat
          label="Customers"
          value={stats.customers.toLocaleString("en-IN")}
          icon="users"
          foot={`Average order ${money(stats.averageOrder)}`}
        />
        <Stat
          label="Live products"
          value={stats.liveProducts.toLocaleString("en-IN")}
          icon="bag"
          foot={`${stats.products} total · ${stats.lowStock} low stock`}
        />
      </div>

      <div className="adm-stats">
        <Stat label="Sellers" value={stats.sellers} icon="store" foot={`${stats.pendingSellers} awaiting review`} />
        <Stat
          label="Open messages"
          value={stats.openMessages}
          icon="chat"
          foot={stats.openMessages ? "Reply from Customer Support" : "Inbox clear"}
        />
        <Stat
          label="Image searches"
          value={stats.searchToday}
          icon="camera"
          foot={`${stats.searchCount} logged · AI ${data.search.configured ? "configured" : "needs a key"}`}
        />
        <Stat
          label="Commission earned"
          value={money(stats.commission)}
          icon="tag"
          foot={`${stats.refunds ? `${money(stats.refunds)} refunded` : "No refunds yet"}`}
        />
      </div>

      <div className="adm-grid-2">
        <Card
          title="Revenue"
          subtitle={`${money(periodTotal)} across ${points.reduce((sum, point) => sum + point.orders, 0)} paid orders`}
          tools={<Segmented value={range} onChange={setRange} options={[{ value: "daily", label: "14 days" }, { value: "weekly", label: "8 weeks" }, { value: "monthly", label: "6 months" }]} />}
        >
          <RevenueChart points={points} />
        </Card>

        <Card title="Catalogue mix" subtitle="Paid sales by category, or catalogue share before the first sale">
          <Donut rows={data.categorySplit} />
        </Card>
      </div>

      <div className="adm-grid-2">
        <Card
          title="Recent orders"
          subtitle="Newest first"
          tools={
            <button type="button" className="adm-link" onClick={() => onNavigate("orders")}>
              View all
            </button>
          }
          bodyClassName=""
        >
          {data.recentOrders.length ? (
            <div className="adm-scroll">
              <table className="adm-table" style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th className="adm-hide-sm">Customer</th>
                    <th className="num">Total</th>
                    <th>Status</th>
                    <th className="adm-hide-sm">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map(order => (
                    <tr key={order.orderNumber}>
                      <td className="tight">{order.orderNumber}</td>
                      <td className="adm-hide-sm">
                        <div>{order.customer?.name || "Guest"}</div>
                        <div className="adm-sub">{order.customer?.email || "—"}</div>
                      </td>
                      <td className="num">{money(order.total)}</td>
                      <td>
                        <Badge tone={toneForStatus(order.status)}>{statusLabel(order.status)}</Badge>
                      </td>
                      <td className="adm-hide-sm tight">{dateTime(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="adm-empty" style={{ padding: "26px 12px" }}>
              <div className="adm-empty-title">No orders yet</div>
              <p className="adm-empty-text">Paid orders appear here as soon as a customer checks out.</p>
            </div>
          )}
        </Card>

        <div className="adm-stack">
          <Card title="Best sellers" subtitle="By revenue from paid orders">
            {data.topProducts.length ? (
              <div className="adm-bars">
                {data.topProducts.map(product => (
                  <div className="adm-bar-row" key={product.name}>
                    <div className="adm-bar-label">
                      <span>{product.name}</span>
                      <span>
                        {product.units} · {money(product.revenue)}
                      </span>
                    </div>
                    <div className="adm-bar-track">
                      <div className="adm-bar-fill" style={{ width: `${Math.max(3, (product.revenue / maxProduct) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="adm-hint" style={{ margin: 0 }}>
                No paid sales yet. Once orders come in, your best sellers rank here.
              </p>
            )}
          </Card>

          <Card
            title="Low stock"
            subtitle={stats.outOfStock ? `${stats.outOfStock} out of stock` : "5 units or fewer"}
            tools={
              <button type="button" className="adm-link" onClick={() => onNavigate("products")}>
                Manage
              </button>
            }
          >
            {data.lowStock.length ? (
              <div className="adm-stack" style={{ gap: 8 }}>
                {data.lowStock.slice(0, 5).map(product => (
                  <div className="adm-inline" key={product.id}>
                    <span style={{ fontSize: 12 }}>{product.name}</span>
                    <span className="adm-mini">{product.category}</span>
                    <span className="adm-right">
                      <Badge tone={product.stock === 0 ? "bad" : "warn"}>{product.stock === 0 ? "Out" : `${product.stock} left`}</Badge>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="adm-hint" style={{ margin: 0 }}>
                Every product has healthy stock.
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="adm-grid-2">
        <Card title="Newest customers" subtitle="Accounts and guest checkouts">
          {data.recentCustomers.length ? (
            <div className="adm-stack" style={{ gap: 10 }}>
              {data.recentCustomers.map(customer => (
                <div className="adm-inline" key={customer.email}>
                  <span className="adm-avatar" style={{ width: 30, height: 30, fontSize: 12 }}>
                    {(customer.name || "R")[0]?.toUpperCase()}
                  </span>
                  <div>
                    <div style={{ fontSize: 12 }}>{customer.name}</div>
                    <div className="adm-sub">{customer.email}</div>
                  </div>
                  <span className="adm-right adm-mini">{timeAgo(customer.createdAt)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="adm-hint" style={{ margin: 0 }}>
              No customer accounts yet.
            </p>
          )}
        </Card>

        <Card
          title="AI image search"
          subtitle={data.search.configured ? "Gemini key detected on the server" : "No Gemini key configured"}
          tools={
            <button type="button" className="adm-link" onClick={() => onNavigate("search")}>
              Open
            </button>
          }
        >
          <div className="adm-inline" style={{ marginBottom: 10 }}>
            <Badge tone={data.search.configured ? "good" : "warn"}>
              {data.search.configured ? "Configured" : "Needs key"}
            </Badge>
            <span className="adm-mini">Match threshold {data.search.threshold.toFixed(2)}</span>
            <span className="adm-mini adm-right">{stats.searchToday} searches today</span>
          </div>
          {data.search.recent.length ? (
            <div className="adm-stack" style={{ gap: 8 }}>
              {data.search.recent.map((entry, index) => (
                <div className="adm-inline" key={index}>
                  <Badge tone={entry.ok ? "good" : "bad"}>{entry.ok ? "Match" : "Failed"}</Badge>
                  <span className="adm-mini">
                    {entry.matches} result{entry.matches === 1 ? "" : "s"} · top {Math.round(entry.topScore * 100)}%
                  </span>
                  <span className="adm-right adm-mini">{timeAgo(entry.at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="adm-hint" style={{ margin: 0 }}>
              Real searches appear here. Upload a photo on the storefront to record one.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
