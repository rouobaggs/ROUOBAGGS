"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/catalog";
import type { Taxonomy } from "@/lib/taxonomy";
import ImageUploader from "@/components/admin/ImageUploader";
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
  errorText,
  money,
  useApi,
} from "@/components/admin/ui";

type Payload = { products: Product[]; taxonomy: Taxonomy };

type VariantRow = { colour: string; sku: string; stock: string };

type Form = {
  id?: number;
  name: string;
  sku: string;
  category: string;
  subcategory: string;
  collection: string;
  collections: string;
  colors: string;
  mrp: string;
  price: string;
  stock: string;
  material: string;
  size: string;
  strap: string;
  image: string;
  images: string;
  description: string;
  bestseller: boolean;
  newArrival: boolean;
  active: boolean;
  variants: VariantRow[];
};

const blank = (taxonomy?: Taxonomy): Form => ({
  name: "",
  sku: "",
  category: taxonomy?.categories.find(entry => entry.active)?.name || "",
  subcategory: "",
  collection: taxonomy?.collections.find(entry => entry.active)?.name || "",
  collections: "",
  colors: "",
  mrp: "",
  price: "",
  stock: "0",
  material: "Premium Vegan Leather",
  size: "",
  strap: "",
  image: "",
  images: "",
  description: "",
  bestseller: false,
  newArrival: false,
  active: true,
  variants: [],
});

const fromProduct = (product: Product): Form => ({
  id: product.id,
  name: product.name,
  sku: product.sku,
  category: product.category,
  subcategory: product.subcategory || "",
  collection: product.collection,
  collections: (product.collections || []).join(", "),
  colors: product.colors.join(", "),
  mrp: String(product.mrp),
  price: String(product.price),
  stock: String(product.stock),
  material: product.material || "",
  size: product.size || "",
  strap: product.strap || "",
  image: product.image || "",
  images: (product.images || []).filter(src => src !== product.image).join("\n"),
  description: product.description || "",
  bestseller: Boolean(product.bestseller),
  newArrival: Boolean(product.newArrival),
  active: product.active !== false,
  variants: (product.variants || []).map(variant => ({
    colour: variant.colour,
    sku: variant.sku,
    stock: String(variant.stock),
  })),
});

export default function Products() {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/products");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(blank());
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const products = data?.products || [];
  const taxonomy = data?.taxonomy;

  const subcategories = useMemo(
    () => (taxonomy?.categories || []).filter(item => item.parent === form.category),
    [taxonomy, form.category],
  );

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter(product => {
      if (category && product.category !== category) return false;
      if (status === "live" && product.active === false) return false;
      if (status === "hidden" && product.active !== false) return false;
      if (status === "low" && product.stock > 5) return false;
      if (status === "out" && product.stock !== 0) return false;
      if (status === "pending" && product.approvalStatus !== "PENDING") return false;
      if (!term) return true;
      return [product.name, product.sku, product.category, product.subcategory, product.collection, product.material]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [products, query, category, status]);

  const stats = useMemo(
    () => ({
      total: products.length,
      live: products.filter(product => product.active !== false).length,
      low: products.filter(product => product.active !== false && product.stock > 0 && product.stock <= 5).length,
      out: products.filter(product => product.stock === 0).length,
      pending: products.filter(product => product.approvalStatus === "PENDING").length,
    }),
    [products],
  );

  function startCreate() {
    setForm(blank(taxonomy));
    setFormError("");
    setOpen(true);
  }

  function startEdit(product: Product) {
    setForm(fromProduct(product));
    setFormError("");
    setOpen(true);
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm(current => ({ ...current, [key]: value }));

  // The uploader works on one ordered list; the form still stores the primary
  // image in `image` and the rest in `images` (one per line) for the product API.
  const gallery = useMemo(() => {
    const rest = form.images.split("\n").map(line => line.trim()).filter(Boolean);
    return [...new Set([form.image, ...rest].filter(Boolean))];
  }, [form.image, form.images]);

  const setGallery = (next: string[]) =>
    setForm(current => ({ ...current, image: next[0] || "", images: next.slice(1).join("\n") }));

  const notify = (message: string, kind: "ok" | "error" = "ok") => setNotice(kind === "error" ? `Upload error: ${message}` : message);

  async function save() {
    setBusy(true);
    setFormError("");
    try {
      const payload = {
        id: form.id,
        name: form.name,
        sku: form.sku,
        category: form.category,
        subcategory: form.subcategory,
        collection: form.collection,
        collections: form.collections,
        colors: form.colors,
        mrp: Number(form.mrp),
        price: Number(form.price),
        stock: Number(form.stock),
        material: form.material,
        size: form.size,
        strap: form.strap,
        image: form.image,
        images: form.images,
        description: form.description,
        bestseller: form.bestseller,
        newArrival: form.newArrival,
        active: form.active,
        variants: form.variants.map(variant => ({
          colour: variant.colour,
          sku: variant.sku,
          stock: Number(variant.stock) || 0,
        })),
      };
      const result = await api<{ product: Product }>("/api/admin/products", { method: "POST", json: payload });
      setOpen(false);
      setNotice(`${result.product.name} saved. The storefront updates immediately.`);
      await reload();
    } catch (cause) {
      setFormError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: number, body: Record<string, unknown>, message: string) {
    try {
      await api("/api/admin/products", { method: "PATCH", json: { id, ...body } });
      setNotice(message);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function remove(product: Product) {
    if (!window.confirm(`Delete ${product.name}? This cannot be undone. Past orders keep their record.`)) return;
    try {
      await api(`/api/admin/products?id=${product.id}`, { method: "DELETE" });
      setNotice(`${product.name} deleted.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  if (loading && !data) return <Loading label="Loading catalogue" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Every field below is stored in the live catalogue and read by the storefront, filters and checkout.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button type="button" className="adm-btn" onClick={startCreate}>
            <Icon name="plus" size={14} /> New product
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/cannot|failed|exist|valid|error|already/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Products" value={stats.total} icon="bag" foot={`${stats.live} visible on the storefront`} />
        <Stat label="Low stock" value={stats.low} icon="alert" foot="5 units or fewer" />
        <Stat label="Out of stock" value={stats.out} icon="ban" foot={stats.out ? "Hidden from purchase" : "All products available"} />
        <Stat label="Awaiting approval" value={stats.pending} icon="clock" foot="Seller submissions" />
      </div>

      <Card
        title="Catalogue"
        subtitle={`${rows.length} of ${products.length} products`}
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Search name, SKU, material…" />
            <select className="adm-select" value={category} onChange={event => setCategory(event.target.value)} aria-label="Filter by category">
              <option value="">All categories</option>
              {(taxonomy?.categories || []).map(item => (
                <option key={item.name} value={item.name}>
                  {item.parent ? `— ${item.name}` : item.name}
                </option>
              ))}
            </select>
            <select className="adm-select" value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter by status">
              <option value="">Any status</option>
              <option value="live">Live</option>
              <option value="hidden">Hidden</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="pending">Pending review</option>
            </select>
          </div>
        }
      >
        {rows.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="adm-hide-sm">Category</th>
                  <th className="num">Price</th>
                  <th className="num">Stock</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(product => (
                  <tr key={product.id}>
                    <td>
                      <div className="adm-product-cell">
                        {product.image ? (
                          <img className="adm-thumb" src={product.image} alt="" loading="lazy" />
                        ) : (
                          <span className="adm-thumb" style={{ display: "grid", placeItems: "center" }}>
                            <Icon name="image" size={15} />
                          </span>
                        )}
                        <div>
                          <div className="adm-product-name">{product.name}</div>
                          <div className="adm-product-meta">
                            {product.sku} · {product.colors.slice(0, 3).join(", ") || "No colours"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="adm-hide-sm">
                      <div>{product.category}</div>
                      {product.subcategory ? <div className="adm-sub">{product.subcategory}</div> : null}
                    </td>
                    <td className="num">
                      <div>{money(product.price)}</div>
                      {product.mrp > product.price ? (
                        <div className="adm-sub" style={{ textDecoration: "line-through" }}>
                          {money(product.mrp)}
                        </div>
                      ) : null}
                    </td>
                    <td className="num">
                      <Badge tone={product.stock === 0 ? "bad" : product.stock <= 5 ? "warn" : "good"}>
                        {product.stock === 0 ? "Out" : `${product.stock}`}
                      </Badge>
                    </td>
                    <td>
                      <div className="adm-pill-row">
                        <Badge tone={product.active === false ? "neutral" : "good"}>
                          {product.active === false ? "Hidden" : "Live"}
                        </Badge>
                        {product.approvalStatus === "PENDING" ? <Badge tone="warn">Review</Badge> : null}
                        {product.bestseller ? <Badge tone="rose">Bestseller</Badge> : null}
                        {product.newArrival ? <Badge tone="info">New</Badge> : null}
                      </div>
                    </td>
                    <td>
                      <div className="adm-row-actions">
                        {product.approvalStatus === "PENDING" ? (
                          <button
                            type="button"
                            className="adm-btn sm"
                            onClick={() => void patch(product.id, { approvalStatus: "APPROVED" }, `${product.name} approved.`)}
                          >
                            Approve
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="adm-btn icon"
                          onClick={() => startEdit(product)}
                          aria-label={`Edit ${product.name}`}
                          title="Edit"
                        >
                          <Icon name="edit" size={13} />
                        </button>
                        <button
                          type="button"
                          className="adm-btn icon"
                          onClick={() =>
                            void patch(
                              product.id,
                              { active: product.active === false },
                              `${product.name} is now ${product.active === false ? "live" : "hidden"}.`,
                            )
                          }
                          aria-label={product.active === false ? `Show ${product.name}` : `Hide ${product.name}`}
                          title={product.active === false ? "Show" : "Hide"}
                        >
                          <Icon name={product.active === false ? "eye" : "ban"} size={13} />
                        </button>
                        <button
                          type="button"
                          className="adm-btn icon"
                          onClick={() => void remove(product)}
                          aria-label={`Delete ${product.name}`}
                          title="Delete"
                        >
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
            title={products.length ? "No products match those filters" : "Your catalogue is empty"}
            text={products.length ? "Clear the search or status filter to see everything." : "Add your first product to open the store."}
            action={
              <button type="button" className="adm-btn" onClick={startCreate}>
                <Icon name="plus" size={14} /> New product
              </button>
            }
          />
        )}
      </Card>

      <Modal
        open={open}
        title={form.id ? "Edit product" : "New product"}
        subtitle={form.id ? `Product #${form.id}` : "Saved straight into the live catalogue"}
        onClose={() => setOpen(false)}
        size="xwide"
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void save()} disabled={busy}>
              {busy ? "Saving…" : form.id ? "Save changes" : "Create product"}
            </button>
          </>
        }
      >
        {formError ? <Notice kind="error">{formError}</Notice> : null}
        <div className="adm-form-grid" style={{ marginTop: formError ? 12 : 0 }}>
          <Field label="Product name" span>
            <input className="adm-input" value={form.name} onChange={event => set("name", event.target.value)} placeholder="The Peony Mini" />
          </Field>
          <Field label="SKU" hint="Blank generates one from the name.">
            <input className="adm-input" value={form.sku} onChange={event => set("sku", event.target.value)} placeholder="RO-PEO-001" />
          </Field>
          <Field label="Category">
            <select
              className="adm-select"
              value={form.category}
              onChange={event => {
                set("category", event.target.value);
                set("subcategory", "");
              }}
            >
              <option value="">Choose…</option>
              {(taxonomy?.categories || []).map(item => (
                <option key={item.name} value={item.name}>
                  {item.parent ? `— ${item.name}` : item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Subcategory" hint={subcategories.length ? undefined : "Add subcategories under Categories."}>
            <select className="adm-select" value={form.subcategory} onChange={event => set("subcategory", event.target.value)}>
              <option value="">None</option>
              {subcategories.map(item => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Collection">
            <select className="adm-select" value={form.collection} onChange={event => set("collection", event.target.value)}>
              <option value="">Choose…</option>
              {(taxonomy?.collections || []).map(item => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Also in collections" hint="Comma separated; blank uses the collection above." span>
            <input className="adm-input" value={form.collections} onChange={event => set("collections", event.target.value)} placeholder="Entry, Signature" />
          </Field>
          <Field label="Selling price (₹)">
            <input className="adm-input" type="number" min="0" value={form.price} onChange={event => set("price", event.target.value)} />
          </Field>
          <Field label="MRP (₹)">
            <input className="adm-input" type="number" min="0" value={form.mrp} onChange={event => set("mrp", event.target.value)} />
          </Field>
          <Field label="Stock">
            <input className="adm-input" type="number" min="0" step="1" value={form.stock} onChange={event => set("stock", event.target.value)} />
          </Field>
          <Field label="Colours" hint="Comma separated, e.g. Blush, Black">
            <input className="adm-input" value={form.colors} onChange={event => set("colors", event.target.value)} />
          </Field>
          <Field label="Material">
            <input className="adm-input" value={form.material} onChange={event => set("material", event.target.value)} />
          </Field>
          <Field label="Size">
            <input className="adm-input" value={form.size} onChange={event => set("size", event.target.value)} placeholder="23 × 17 × 8 cm" />
          </Field>
          <Field label="Strap">
            <input className="adm-input" value={form.strap} onChange={event => set("strap", event.target.value)} />
          </Field>
          <Field
            label="Product photos"
            hint="Upload from this device. The first photo is the cover; the rest appear in the product gallery, in order."
            span
          >
            <ImageUploader value={gallery} onChange={setGallery} productId={form.id} notify={notify} />
          </Field>
          <Field label="Description" span>
            <textarea className="adm-textarea" value={form.description} onChange={event => set("description", event.target.value)} />
          </Field>
        </div>

        <div className="adm-divider" style={{ margin: "16px 0" }} />

        <div className="adm-inline" style={{ marginBottom: 8 }}>
          <strong className="adm-label">Variants</strong>
          <button
            type="button"
            className="adm-btn ghost sm adm-right"
            onClick={() => set("variants", [...form.variants, { colour: "", sku: "", stock: "0" }])}
          >
            <Icon name="plus" size={12} /> Add variant
          </button>
        </div>
        {form.variants.length ? (
          <div className="adm-stack" style={{ gap: 6 }}>
            {form.variants.map((variant, index) => (
              <div key={index} className="adm-inline">
                <input
                  className="adm-input"
                  style={{ flex: "1 1 90px" }}
                  placeholder="Colour"
                  value={variant.colour}
                  onChange={event =>
                    set("variants", form.variants.map((row, i) => (i === index ? { ...row, colour: event.target.value } : row)))
                  }
                />
                <input
                  className="adm-input"
                  style={{ flex: "1 1 90px" }}
                  placeholder="SKU"
                  value={variant.sku}
                  onChange={event =>
                    set("variants", form.variants.map((row, i) => (i === index ? { ...row, sku: event.target.value } : row)))
                  }
                />
                <input
                  className="adm-input"
                  style={{ flex: "0 0 74px" }}
                  type="number"
                  min="0"
                  placeholder="Stock"
                  value={variant.stock}
                  onChange={event =>
                    set("variants", form.variants.map((row, i) => (i === index ? { ...row, stock: event.target.value } : row)))
                  }
                />
                <button
                  type="button"
                  className="adm-btn icon"
                  onClick={() => set("variants", form.variants.filter((_, i) => i !== index))}
                  aria-label="Remove variant"
                >
                  <Icon name="close" size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="adm-hint" style={{ margin: 0 }}>
            Optional. Add one row per colour if you track stock separately.
          </p>
        )}

        <div className="adm-divider" style={{ margin: "16px 0" }} />

        <div className="adm-checks">
          <label className="adm-check">
            <input type="checkbox" checked={form.active} onChange={event => set("active", event.target.checked)} /> Visible on
            the storefront
          </label>
          <label className="adm-check">
            <input type="checkbox" checked={form.bestseller} onChange={event => set("bestseller", event.target.checked)} />{" "}
            Bestseller
          </label>
          <label className="adm-check">
            <input type="checkbox" checked={form.newArrival} onChange={event => set("newArrival", event.target.checked)} /> New
            arrival
          </label>
        </div>
        {form.id ? (
          <p className="adm-hint" style={{ marginTop: 10 }}>
            Hiding a product keeps it in this list and in past orders, but removes it from the shop, filters and search.
          </p>
        ) : null}
      </Modal>
    </>
  );
}
