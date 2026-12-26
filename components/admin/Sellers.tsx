"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/catalog";
import type { Seller } from "@/lib/admin/types";
import ImageUploader from "@/components/admin/ImageUploader";
import {
  Badge,
  Card,
  Drawer,
  Empty,
  Field,
  Icon,
  Loading,
  Modal,
  Notice,
  SearchBox,
  Stat,
  api,
  dateShort,
  errorText,
  money,
  statusLabel,
  timeAgo,
  toneForStatus,
  useApi,
} from "@/components/admin/ui";

type Performance = { products: number; pending: number; units: number; revenue: number; orders: number };
type Payload = { sellers: Seller[]; products: Product[]; performance: Record<string, Performance> };

type SellerForm = {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  gstin: string;
  categories: string;
  commission: string;
  notes: string;
};

const blankSeller: SellerForm = {
  businessName: "",
  ownerName: "",
  email: "",
  phone: "",
  city: "",
  state: "",
  gstin: "",
  categories: "",
  commission: "10",
  notes: "",
};

type ProductForm = { name: string; category: string; collection: string; price: string; mrp: string; stock: string; image: string };

export default function Sellers() {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/sellers");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<SellerForm>(blankSeller);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [commission, setCommission] = useState("");
  const [notes, setNotes] = useState("");
  const [productOpen, setProductOpen] = useState(false);
  const [productForm, setProductForm] = useState<ProductForm>({
    name: "",
    category: "",
    collection: "Signature",
    price: "",
    mrp: "",
    stock: "0",
    image: "",
  });
  const [productError, setProductError] = useState("");

  const sellers = data?.sellers || [];
  const products = data?.products || [];
  const performance = data?.performance || {};
  const seller = sellers.find(entry => entry.id === activeId) || null;
  const sellerProducts = seller ? products.filter(product => product.sellerId === seller.id) : [];

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return sellers.filter(entry => {
      if (status && entry.status !== status) return false;
      if (!term) return true;
      return [entry.businessName, entry.ownerName, entry.email, entry.city, ...entry.categories]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [sellers, query, status]);

  const totalRevenue = Object.values(performance).reduce((sum, row) => sum + row.revenue, 0);
  const pendingProducts = products.filter(product => product.approvalStatus === "PENDING").length;

  function openSeller(entry: Seller) {
    setActiveId(entry.id);
    setCommission(String(entry.commission));
    setNotes(entry.notes || "");
    setProductError("");
  }

  function startCreate() {
    setForm(blankSeller);
    setFormError("");
    setCreateOpen(true);
  }

  async function createSeller() {
    setBusy(true);
    setFormError("");
    try {
      await api("/api/admin/sellers", {
        method: "POST",
        json: {
          ...form,
          commission: Number(form.commission) || 0,
          categories: form.categories.split(",").map(entry => entry.trim()).filter(Boolean),
        },
      });
      setCreateOpen(false);
      setNotice(`${form.businessName} added as a pending seller.`);
      await reload();
    } catch (cause) {
      setFormError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function update(id: string, body: Record<string, unknown>, message: string) {
    try {
      await api("/api/admin/sellers", { method: "PATCH", json: { id, ...body } });
      setNotice(message);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function removeSeller(entry: Seller) {
    if (!window.confirm(`Remove ${entry.businessName}? Their products must be deleted first.`)) return;
    try {
      await api(`/api/admin/sellers?id=${entry.id}`, { method: "DELETE" });
      setActiveId(null);
      setNotice(`${entry.businessName} removed.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  function startProduct() {
    if (!seller) return;
    setProductForm({
      name: "",
      category: seller.categories[0] || "",
      collection: "Signature",
      price: "",
      mrp: "",
      stock: "0",
      image: "",
    });
    setProductError("");
    setProductOpen(true);
  }

  async function createProduct() {
    if (!seller) return;
    setBusy(true);
    setProductError("");
    try {
      await api("/api/admin/products", {
        method: "POST",
        json: {
          name: productForm.name,
          category: productForm.category,
          collection: productForm.collection,
          price: Number(productForm.price),
          mrp: Number(productForm.mrp || productForm.price),
          stock: Number(productForm.stock),
          image: productForm.image,
          sellerId: seller.id,
          approvalStatus: "PENDING",
          active: false,
        },
      });
      setProductOpen(false);
      setNotice(`${productForm.name} submitted to ${seller.businessName}'s catalogue for approval.`);
      await reload();
    } catch (cause) {
      setProductError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function decideProduct(product: Product, approve: boolean) {
    try {
      await api("/api/admin/products", {
        method: "PATCH",
        json: { id: product.id, approvalStatus: approve ? "APPROVED" : "REJECTED", active: approve },
      });
      setNotice(`${product.name} ${approve ? "approved and published" : "rejected and kept hidden"}.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  if (loading && !data) return <Loading label="Loading sellers" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Applications, commissions, catalogues and live sales performance. Approving a seller publishes their approved
          products; pending items stay hidden.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button type="button" className="adm-btn" onClick={startCreate}>
            <Icon name="plus" size={14} /> Add seller
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/cannot|failed|exist|error|reject|first/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Sellers" value={sellers.length} icon="store" foot={`${sellers.filter(entry => entry.status === "ACTIVE").length} active`} />
        <Stat
          label="Applications"
          value={sellers.filter(entry => entry.status === "PENDING").length}
          icon="clock"
          foot="Awaiting a decision"
        />
        <Stat label="Seller revenue" value={money(totalRevenue)} icon="card" foot="From paid orders" />
        <Stat label="Products to review" value={pendingProducts} icon="bag" foot="Across all catalogues" />
      </div>

      <Card
        title="Seller directory"
        subtitle={`${rows.length} of ${sellers.length}`}
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Business, owner, city…" />
            <select className="adm-select" value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter sellers">
              <option value="">Any status</option>
              <option value="PENDING">Pending</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        }
      >
        {rows.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th className="adm-hide-sm">Contact</th>
                  <th className="num">Catalogue</th>
                  <th className="num">Revenue</th>
                  <th className="num adm-hide-sm">Commission</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(entry => {
                  const perf = performance[entry.id] || { products: 0, pending: 0, units: 0, revenue: 0, orders: 0 };
                  return (
                    <tr key={entry.id}>
                      <td>
                        <div className="adm-product-name">{entry.businessName}</div>
                        <div className="adm-product-meta">
                          {entry.ownerName} · {entry.city}
                        </div>
                      </td>
                      <td className="adm-hide-sm">
                        <div style={{ fontSize: 11.5 }}>{entry.email}</div>
                        <div className="adm-sub">{entry.phone}</div>
                      </td>
                      <td className="num">
                        <div>{perf.products}</div>
                        {perf.pending ? <div className="adm-sub">{perf.pending} pending</div> : null}
                      </td>
                      <td className="num">{money(perf.revenue)}</td>
                      <td className="num adm-hide-sm">{entry.commission}%</td>
                      <td>
                        <Badge tone={toneForStatus(entry.status)}>{statusLabel(entry.status)}</Badge>
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          {entry.status === "PENDING" ? (
                            <button
                              type="button"
                              className="adm-btn sm"
                              onClick={() => void update(entry.id, { action: "approve" }, `${entry.businessName} approved.`)}
                            >
                              Approve
                            </button>
                          ) : null}
                          <button type="button" className="adm-btn icon" onClick={() => openSeller(entry)} aria-label={`Review ${entry.businessName}`} title="Review">
                            <Icon name="eye" size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="store"
            title={sellers.length ? "No sellers match" : "No sellers yet"}
            text={
              sellers.length
                ? "Clear the search or status filter."
                : "Seller applications and manual onboarding both appear here. Add a seller to start a catalogue."
            }
            action={
              <button type="button" className="adm-btn" onClick={startCreate}>
                <Icon name="plus" size={14} /> Add seller
              </button>
            }
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        title="Add a seller"
        subtitle="Creates a pending application you can approve"
        onClose={() => setCreateOpen(false)}
        size="wide"
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setCreateOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void createSeller()} disabled={busy}>
              {busy ? "Adding…" : "Add seller"}
            </button>
          </>
        }
      >
        {formError ? <Notice kind="error">{formError}</Notice> : null}
        <div className="adm-form-grid" style={{ marginTop: formError ? 12 : 0 }}>
          <Field label="Business name">
            <input className="adm-input" value={form.businessName} onChange={event => setForm({ ...form, businessName: event.target.value })} />
          </Field>
          <Field label="Owner name">
            <input className="adm-input" value={form.ownerName} onChange={event => setForm({ ...form, ownerName: event.target.value })} />
          </Field>
          <Field label="Email">
            <input className="adm-input" type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label="Phone">
            <input className="adm-input" value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label="City">
            <input className="adm-input" value={form.city} onChange={event => setForm({ ...form, city: event.target.value })} />
          </Field>
          <Field label="State">
            <input className="adm-input" value={form.state} onChange={event => setForm({ ...form, state: event.target.value })} />
          </Field>
          <Field label="GSTIN" hint="Optional">
            <input className="adm-input" value={form.gstin} onChange={event => setForm({ ...form, gstin: event.target.value })} />
          </Field>
          <Field label="Commission %">
            <input className="adm-input" type="number" min="0" max="50" value={form.commission} onChange={event => setForm({ ...form, commission: event.target.value })} />
          </Field>
          <Field label="Categories" span hint="Comma separated; used when adding their first product.">
            <input className="adm-input" value={form.categories} onChange={event => setForm({ ...form, categories: event.target.value })} placeholder="Tote Bags, Sling Bags" />
          </Field>
          <Field label="Notes" span>
            <textarea className="adm-textarea" style={{ minHeight: 70 }} value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} />
          </Field>
        </div>
      </Modal>

      <Drawer
        open={Boolean(seller)}
        title={seller?.businessName || "Seller"}
        subtitle={seller ? `${seller.ownerName} · ${seller.city}, ${seller.state}` : undefined}
        onClose={() => setActiveId(null)}
        footer={
          seller ? (
            <>
              <button type="button" className="adm-btn danger" onClick={() => void removeSeller(seller)}>
                Remove
              </button>
              {seller.status === "ACTIVE" ? (
                <button type="button" className="adm-btn ghost" onClick={() => void update(seller.id, { action: "suspend" }, `${seller.businessName} suspended.`)}>
                  Suspend
                </button>
              ) : (
                <button type="button" className="adm-btn ghost" onClick={() => void update(seller.id, { action: "reactivate" }, `${seller.businessName} reactivated.`)}>
                  Reactivate
                </button>
              )}
              {seller.status === "PENDING" ? (
                <>
                  <button type="button" className="adm-btn danger" onClick={() => void update(seller.id, { action: "reject" }, `${seller.businessName} rejected.`)}>
                    Reject
                  </button>
                  <button type="button" className="adm-btn" onClick={() => void update(seller.id, { action: "approve" }, `${seller.businessName} approved.`)}>
                    Approve seller
                  </button>
                </>
              ) : null}
            </>
          ) : null
        }
      >
        {seller ? (
          <>
            <div className="adm-inline">
              <Badge tone={toneForStatus(seller.status)}>{statusLabel(seller.status)}</Badge>
              <span className="adm-mini">Applied {dateShort(seller.createdAt)}</span>
              {seller.reviewedAt ? <span className="adm-mini">Reviewed {timeAgo(seller.reviewedAt)}</span> : null}
            </div>

            <Card title="Contact & compliance" bodyClassName="">
              <dl className="adm-kv">
                <dt>Email</dt>
                <dd>{seller.email}</dd>
                <dt>Phone</dt>
                <dd>{seller.phone}</dd>
                <dt>Location</dt>
                <dd>
                  {seller.city}, {seller.state}
                </dd>
                <dt>GSTIN</dt>
                <dd>{seller.gstin || "Not provided"}</dd>
                <dt>Categories</dt>
                <dd>{seller.categories.join(", ") || "Not specified"}</dd>
              </dl>
            </Card>

            <Card title="Performance" subtitle="Paid orders only">
              <div className="adm-stats" style={{ margin: 0 }}>
                <Stat label="Revenue" value={money(performance[seller.id]?.revenue || 0)} icon="card" />
                <Stat label="Units sold" value={performance[seller.id]?.units || 0} icon="bag" />
                <Stat label="Orders" value={performance[seller.id]?.orders || 0} icon="receipt" />
              </div>
            </Card>

            <Card title="Commission" subtitle="Applied to this seller's sales and finance reporting">
              <div className="adm-inline">
                <input
                  className="adm-input"
                  style={{ width: 110 }}
                  type="number"
                  min="0"
                  max="50"
                  value={commission}
                  onChange={event => setCommission(event.target.value)}
                />
                <span className="adm-mini">%</span>
                <button
                  type="button"
                  className="adm-btn sm"
                  onClick={() => void update(seller.id, { commission: Number(commission) || 0 }, `Commission set to ${commission}%.`)}
                >
                  Save
                </button>
              </div>
            </Card>

            <Card
              title={`Catalogue (${sellerProducts.length})`}
              subtitle="Seller submissions stay hidden until approved"
              tools={
                <button type="button" className="adm-btn sm" onClick={startProduct}>
                  <Icon name="plus" size={12} /> Add product
                </button>
              }
            >
              {sellerProducts.length ? (
                <div className="adm-stack" style={{ gap: 10 }}>
                  {sellerProducts.map(product => (
                    <div key={product.id} className="adm-inline">
                      {product.image ? (
                        <img className="adm-thumb" style={{ width: 34, height: 42 }} src={product.image} alt="" />
                      ) : (
                        <span className="adm-thumb" style={{ width: 34, height: 42, display: "grid", placeItems: "center" }}>
                          <Icon name="image" size={13} />
                        </span>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12 }}>{product.name}</div>
                        <div className="adm-sub">
                          {money(product.price)} · {product.stock} in stock
                        </div>
                      </div>
                      <div className="adm-right adm-inline">
                        <Badge
                          tone={
                            product.approvalStatus === "APPROVED" ? "good" : product.approvalStatus === "REJECTED" ? "bad" : "warn"
                          }
                        >
                          {statusLabel(product.approvalStatus || "APPROVED")}
                        </Badge>
                        {product.approvalStatus === "PENDING" || !product.approvalStatus ? (
                          <>
                            <button type="button" className="adm-btn sm" onClick={() => void decideProduct(product, true)}>
                              Approve
                            </button>
                            <button type="button" className="adm-btn icon" onClick={() => void decideProduct(product, false)} aria-label="Reject product">
                              <Icon name="close" size={12} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="adm-hint" style={{ margin: 0 }}>
                  No products yet. Add one to test the approval flow.
                </p>
              )}
            </Card>

            <Card title="Internal notes">
              <textarea className="adm-textarea" value={notes} onChange={event => setNotes(event.target.value)} />
              <div style={{ marginTop: 8, textAlign: "right" }}>
                <button type="button" className="adm-btn sm" onClick={() => void update(seller.id, { notes }, "Seller notes saved.")}>
                  Save notes
                </button>
              </div>
            </Card>
          </>
        ) : null}
      </Drawer>

      <Modal
        open={productOpen}
        title="Add a product to this seller"
        subtitle={seller ? `${seller.businessName} · submitted for your approval` : undefined}
        onClose={() => setProductOpen(false)}
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setProductOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void createProduct()} disabled={busy}>
              {busy ? "Saving…" : "Add to catalogue"}
            </button>
          </>
        }
      >
        {productError ? <Notice kind="error">{productError}</Notice> : null}
        <div className="adm-form-grid" style={{ marginTop: productError ? 12 : 0 }}>
          <Field label="Name" span>
            <input className="adm-input" value={productForm.name} onChange={event => setProductForm({ ...productForm, name: event.target.value })} />
          </Field>
          <Field label="Category">
            <input className="adm-input" value={productForm.category} onChange={event => setProductForm({ ...productForm, category: event.target.value })} />
          </Field>
          <Field label="Collection">
            <input className="adm-input" value={productForm.collection} onChange={event => setProductForm({ ...productForm, collection: event.target.value })} />
          </Field>
          <Field label="Selling price (₹)">
            <input className="adm-input" type="number" value={productForm.price} onChange={event => setProductForm({ ...productForm, price: event.target.value })} />
          </Field>
          <Field label="MRP (₹)">
            <input className="adm-input" type="number" value={productForm.mrp} onChange={event => setProductForm({ ...productForm, mrp: event.target.value })} />
          </Field>
          <Field label="Stock">
            <input className="adm-input" type="number" value={productForm.stock} onChange={event => setProductForm({ ...productForm, stock: event.target.value })} />
          </Field>
          <Field label="Product photo" span hint="Upload from this device; it is stored in Supabase Storage.">
            <ImageUploader
              value={productForm.image ? [productForm.image] : []}
              onChange={next => setProductForm({ ...productForm, image: next[0] || "" })}
              folder="products"
              maxFiles={1}
              label="product photo"
              notify={(message, tone) => {
                if (tone === "error") setProductError(message);
                else setNotice(message);
              }}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
