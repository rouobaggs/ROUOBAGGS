"use client";

import { useMemo, useState } from "react";
import type { Coupon } from "@/lib/admin/types";
import {
  Badge,
  Card,
  Empty,
  Field,
  Icon,
  Loading,
  Modal,
  Notice,
  SearchBox,
  Stat,
  Toggle,
  api,
  dateShort,
  errorText,
  money,
  useApi,
} from "@/components/admin/ui";

type Row = Coupon & {
  state: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED" | "PAUSED";
  stats: { orders: number; discount: number; revenue: number };
};

type Payload = {
  coupons: Row[];
  totals: { all: number; active: number; redemptions: number; discountGiven: number; attributedRevenue: number };
};

type Form = {
  id?: string;
  code: string;
  description: string;
  type: "PERCENT" | "FLAT";
  value: string;
  minOrder: string;
  maxDiscount: string;
  expiresAt: string;
  usageLimit: string;
  active: boolean;
};

const blank: Form = {
  code: "",
  description: "",
  type: "PERCENT",
  value: "10",
  minOrder: "0",
  maxDiscount: "",
  expiresAt: "",
  usageLimit: "0",
  active: true,
};

const fromCoupon = (coupon: Row): Form => ({
  id: coupon.id,
  code: coupon.code,
  description: coupon.description,
  type: coupon.type,
  value: String(coupon.value),
  minOrder: String(coupon.minOrder),
  maxDiscount: coupon.maxDiscount ? String(coupon.maxDiscount) : "",
  expiresAt: coupon.expiresAt ? coupon.expiresAt.slice(0, 10) : "",
  usageLimit: String(coupon.usageLimit),
  active: coupon.active,
});

const stateTone = (state: Row["state"]) =>
  state === "ACTIVE" ? "good" : state === "SCHEDULED" ? "info" : state === "EXHAUSTED" ? "warn" : "neutral";

const stateLabel = (state: Row["state"]) =>
  state === "ACTIVE" ? "Active" : state === "SCHEDULED" ? "Scheduled" : state === "EXHAUSTED" ? "Used up" : state === "PAUSED" ? "Paused" : "Expired";

const offerText = (coupon: Pick<Coupon, "type" | "value" | "maxDiscount">) =>
  coupon.type === "PERCENT"
    ? `${coupon.value}% off${coupon.maxDiscount ? ` up to ${money(coupon.maxDiscount)}` : ""}`
    : `${money(coupon.value)} off`;

export default function Offers() {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/coupons");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const coupons = data?.coupons || [];
  const totals = data?.totals;

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return coupons.filter(coupon => {
      if (filter && coupon.state !== filter) return false;
      if (!term) return true;
      return `${coupon.code} ${coupon.description}`.toLowerCase().includes(term);
    });
  }, [coupons, query, filter]);

  // One stable timestamp per visit; reading Date.now() during render would make
  // the render impure (and React's compiler rejects it).
  const [now] = useState(() => Date.now());

  const calendar = useMemo(
    () =>
      coupons
        .filter(coupon => coupon.active && coupon.expiresAt && new Date(coupon.expiresAt).getTime() > now)
        .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime())
        .slice(0, 5),
    [coupons, now],
  );

  const best = useMemo(
    () => [...coupons].filter(coupon => coupon.stats.orders > 0).sort((a, b) => b.stats.revenue - a.stats.revenue).slice(0, 5),
    [coupons],
  );

  function startCreate() {
    setForm(blank);
    setFormError("");
    setOpen(true);
  }

  function startEdit(coupon: Row) {
    setForm(fromCoupon(coupon));
    setFormError("");
    setOpen(true);
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(current => ({ ...current, [key]: value }));

  async function save() {
    setBusy(true);
    setFormError("");
    const payload = {
      code: form.code.trim().toUpperCase(),
      description: form.description,
      type: form.type,
      value: Number(form.value),
      minOrder: Number(form.minOrder || 0),
      maxDiscount: form.type === "PERCENT" && form.maxDiscount ? Number(form.maxDiscount) : null,
      expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : "",
      usageLimit: Number(form.usageLimit || 0),
      active: form.active,
    };
    try {
      if (form.id) {
        await api("/api/admin/coupons", { method: "PATCH", json: { id: form.id, ...payload } });
        setNotice(`${payload.code} updated.`);
      } else {
        await api("/api/admin/coupons", { method: "POST", json: payload });
        setNotice(`${payload.code} is live. Customers can use it at checkout.`);
      }
      setOpen(false);
      await reload();
    } catch (cause) {
      setFormError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function patch(coupon: Row, body: Record<string, unknown>, message: string) {
    try {
      await api("/api/admin/coupons", { method: "PATCH", json: { id: coupon.id, ...body } });
      setNotice(message);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function remove(coupon: Row) {
    if (!window.confirm(`Delete ${coupon.code}? Coupons that have been used can only be paused.`)) return;
    try {
      await api(`/api/admin/coupons?id=${coupon.id}`, { method: "DELETE" });
      setNotice(`${coupon.code} deleted.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  if (loading && !data) return <Loading label="Loading offers" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Coupons are validated by the same function that prices the order, so the discount a customer sees is the
          discount they are charged. Redemption counts update when a payment succeeds.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button type="button" className="adm-btn" onClick={startCreate}>
            <Icon name="plus" size={14} /> New coupon
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/failed|error|exist|invalid|exceed|used|valid|larger|already/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Coupons" value={totals?.all || 0} icon="tag" foot={`${totals?.active || 0} active right now`} />
        <Stat label="Redemptions" value={totals?.redemptions || 0} icon="check" foot="Paid orders with a code" />
        <Stat label="Discount given" value={money(totals?.discountGiven || 0)} icon="card" foot="Across all codes" />
        <Stat label="Revenue with codes" value={money(totals?.attributedRevenue || 0)} icon="receipt" foot="Paid order value" />
      </div>

      <Card
        title="Coupons"
        subtitle={`${rows.length} of ${coupons.length}`}
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Code or description…" />
            <select className="adm-select" value={filter} onChange={event => setFilter(event.target.value)} aria-label="Filter coupons">
              <option value="">Any state</option>
              <option value="ACTIVE">Active</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="PAUSED">Paused</option>
              <option value="EXPIRED">Expired</option>
              <option value="EXHAUSTED">Used up</option>
            </select>
          </div>
        }
      >
        {rows.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Offer</th>
                  <th className="num adm-hide-sm">Min order</th>
                  <th>Expiry</th>
                  <th className="num">Used</th>
                  <th>State</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(coupon => (
                  <tr key={coupon.id}>
                    <td>
                      <div className="adm-product-name" style={{ letterSpacing: 0.6 }}>{coupon.code}</div>
                      <div className="adm-product-meta">{coupon.description || "No description"}</div>
                    </td>
                    <td>
                      <div style={{ fontSize: 12.5 }}>{offerText(coupon)}</div>
                      <div className="adm-sub">
                        {coupon.stats.orders} order{coupon.stats.orders === 1 ? "" : "s"} · {money(coupon.stats.discount)} saved
                      </div>
                    </td>
                    <td className="num adm-hide-sm">{coupon.minOrder ? money(coupon.minOrder) : "—"}</td>
                    <td>{coupon.expiresAt ? dateShort(coupon.expiresAt) : "No expiry"}</td>
                    <td className="num">
                      {coupon.used}
                      {coupon.usageLimit ? <span className="adm-sub"> / {coupon.usageLimit}</span> : <span className="adm-sub"> / ∞</span>}
                    </td>
                    <td>
                      <Badge tone={stateTone(coupon.state)}>{stateLabel(coupon.state)}</Badge>
                    </td>
                    <td>
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          className="adm-btn sm ghost"
                          onClick={() =>
                            void patch(
                              coupon,
                              { active: !coupon.active },
                              `${coupon.code} is now ${coupon.active ? "paused" : "active"}.`,
                            )
                          }
                        >
                          {coupon.active ? "Pause" : "Activate"}
                        </button>
                        <button type="button" className="adm-btn icon" onClick={() => startEdit(coupon)} aria-label={`Edit ${coupon.code}`} title="Edit">
                          <Icon name="edit" size={13} />
                        </button>
                        <button type="button" className="adm-btn icon" onClick={() => void remove(coupon)} aria-label={`Delete ${coupon.code}`} title="Delete">
                          <Icon name="trash" size={13} />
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
            icon="tag"
            title={coupons.length ? "No coupons match" : "No offers yet"}
            text={
              coupons.length
                ? "Clear the search or state filter."
                : "Create a percentage or flat discount with an expiry and usage cap. It works at checkout immediately."
            }
            action={
              <button type="button" className="adm-btn" onClick={startCreate}>
                <Icon name="plus" size={14} /> New coupon
              </button>
            }
          />
        )}
      </Card>

      <div className="adm-grid-2" style={{ marginTop: 16 }}>
        <Card title="Expiring next" subtitle="Active codes with a date, soonest first">
          {calendar.length ? (
            <div className="adm-stack" style={{ gap: 10 }}>
              {calendar.map(coupon => {
                const days = Math.ceil((new Date(coupon.expiresAt).getTime() - now) / 86_400_000);
                return (
                  <div className="adm-inline" key={coupon.id}>
                    <span style={{ letterSpacing: 0.5, fontSize: 12 }}>{coupon.code}</span>
                    <span className="adm-mini">{offerText(coupon)}</span>
                    <span className="adm-right">
                      <Badge tone={days <= 3 ? "warn" : "neutral"}>
                        {days <= 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} left`}
                      </Badge>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="adm-hint" style={{ margin: 0 }}>No active coupon has an expiry date.</p>
          )}
        </Card>

        <Card title="Top codes" subtitle="By paid revenue attributed to the code">
          {best.length ? (
            <div className="adm-stack" style={{ gap: 12 }}>
              {best.map(coupon => {
                const max = Math.max(...best.map(entry => entry.stats.revenue), 1);
                return (
                  <div className="adm-bar-row" key={coupon.id}>
                    <div className="adm-bar-label">
                      <span>{coupon.code}</span>
                      <span>{money(coupon.stats.revenue)}</span>
                    </div>
                    <div className="adm-bar-track">
                      <div className="adm-bar-fill" style={{ width: `${Math.max(4, (coupon.stats.revenue / max) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="adm-hint" style={{ margin: 0 }}>No paid order has used a coupon yet.</p>
          )}
        </Card>
      </div>

      <Modal
        open={open}
        title={form.id ? "Edit coupon" : "New coupon"}
        subtitle={form.id ? "Changes apply at the next checkout" : "Works on the storefront cart immediately"}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void save()} disabled={busy}>
              {busy ? "Saving…" : form.id ? "Save changes" : "Create coupon"}
            </button>
          </>
        }
      >
        {formError ? <Notice kind="error">{formError}</Notice> : null}
        <div className="adm-form-grid" style={{ marginTop: formError ? 12 : 0 }}>
          <Field label="Code" hint="Letters, numbers and dashes. Stored uppercase.">
            <input
              className="adm-input"
              value={form.code}
              onChange={event => set("code", event.target.value.toUpperCase())}
              placeholder="WELCOME10"
              maxLength={24}
            />
          </Field>
          <Field label="Discount type">
            <select className="adm-select" value={form.type} onChange={event => set("type", event.target.value as Form["type"])}>
              <option value="PERCENT">Percentage</option>
              <option value="FLAT">Flat amount</option>
            </select>
          </Field>
          <Field label={form.type === "PERCENT" ? "Percent off" : "Amount off (₹)"} hint={form.type === "PERCENT" ? "1–90%" : "Whole rupees"}>
            <input className="adm-input" type="number" min="1" value={form.value} onChange={event => set("value", event.target.value)} />
          </Field>
          <Field label="Maximum discount (₹)" hint={form.type === "PERCENT" ? "Optional cap" : "Not used for flat coupons"}>
            <input
              className="adm-input"
              type="number"
              min="0"
              value={form.maxDiscount}
              onChange={event => set("maxDiscount", event.target.value)}
              disabled={form.type === "FLAT"}
              placeholder={form.type === "FLAT" ? "—" : "No cap"}
            />
          </Field>
          <Field label="Minimum order (₹)" hint="Cart subtotal needed before the code applies.">
            <input className="adm-input" type="number" min="0" value={form.minOrder} onChange={event => set("minOrder", event.target.value)} />
          </Field>
          <Field label="Usage limit" hint="0 means unlimited redemptions.">
            <input className="adm-input" type="number" min="0" value={form.usageLimit} onChange={event => set("usageLimit", event.target.value)} />
          </Field>
          <Field label="Expiry date" hint="Blank never expires.">
            <input className="adm-input" type="date" value={form.expiresAt} onChange={event => set("expiresAt", event.target.value)} />
          </Field>
          <Field label="Description" span>
            <input
              className="adm-input"
              value={form.description}
              onChange={event => set("description", event.target.value)}
              placeholder="Shown in the offer list and on the cart"
              maxLength={160}
            />
          </Field>
        </div>
        <div style={{ marginTop: 12 }}>
          <Toggle checked={form.active} onChange={next => set("active", next)} label={form.active ? "Active at checkout" : "Paused"} />
        </div>
        <div className="adm-note" style={{ marginTop: 14 }}>
          <strong>Preview:</strong> {form.code || "YOURCODE"} — {offerText({ type: form.type, value: Number(form.value) || 0, maxDiscount: Number(form.maxDiscount) || null })}
          {Number(form.minOrder) ? ` on orders over ${money(Number(form.minOrder))}` : ""}
          {form.expiresAt ? `, until ${dateShort(form.expiresAt)}` : ""}.
        </div>
      </Modal>
    </>
  );
}
