"use client";

import { useMemo, useState } from "react";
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
  useApi,
} from "@/components/admin/ui";

type Item = {
  name: string;
  slug: string;
  active: boolean;
  count: number;
  parent?: string | null;
  image?: string;
  description?: string;
  order?: number;
};

type Payload = { categories: Item[]; collections: Item[] };
type Kind = "category" | "collection";

type Form = {
  name: string;
  parent: string;
  image: string;
  description: string;
  active: boolean;
};

const blank: Form = { name: "", parent: "", image: "", description: "", active: true };

export default function Categories() {
  const { data, error, loading, reload } = useApi<Payload>("/api/taxonomy");
  const [kind, setKind] = useState<Kind>("category");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);

  const list = kind === "category" ? data?.categories || [] : data?.collections || [];
  const roots = useMemo(() => list.filter(item => !item.parent), [list]);

  const grouped = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = (item: Item) => !term || `${item.name} ${item.parent || ""}`.toLowerCase().includes(term);
    return roots
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))
      .map(root => ({
        root,
        children: list
          .filter(item => item.parent?.toLowerCase() === root.name.toLowerCase())
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)),
      }))
      .filter(group => matches(group.root) || group.children.some(matches))
      .map(group => ({
        ...group,
        showRoot: matches(group.root),
        children: group.children.filter(matches),
      }))
      .filter(group => group.showRoot || group.children.length);
  }, [roots, list, query]);

  const subcategories = list.filter(item => item.parent);

  function startCreate() {
    setEditing(null);
    setForm(blank);
    setFormError("");
    setOpen(true);
  }

  function startEdit(item: Item) {
    setEditing(item);
    setForm({
      name: item.name,
      parent: item.parent || "",
      image: item.image || "",
      description: item.description || "",
      active: item.active,
    });
    setFormError("");
    setOpen(true);
  }

  async function uploadImage(file: File) {
    setUploading(true);
    setFormError("");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("folder", "categories");
      const result = await api<{ url: string }>("/api/admin/uploads", { method: "POST", body });
      setForm(prev => ({ ...prev, image: result.url }));
      setNotice("Image uploaded. Save the item to keep it.");
    } catch (cause) {
      setFormError(errorText(cause));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!form.name.trim()) return setFormError("Enter a name.");
    setBusy(true);
    setFormError("");
    try {
      if (editing) {
        await api("/api/taxonomy", {
          method: "PATCH",
          json: {
            kind,
            name: editing.name,
            newName: form.name,
            parent: kind === "category" ? form.parent || null : undefined,
            image: form.image || null,
            description: form.description || null,
            active: form.active,
          },
        });
        setNotice(`${form.name} updated.`);
      } else {
        await api("/api/taxonomy", {
          method: "POST",
          json: {
            kind,
            name: form.name,
            parent: kind === "category" ? form.parent || null : undefined,
            image: form.image || undefined,
            description: form.description || undefined,
          },
        });
        setNotice(`${form.name} added.`);
      }
      setOpen(false);
      await reload();
    } catch (cause) {
      setFormError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item: Item) {
    try {
      await api("/api/taxonomy", { method: "PATCH", json: { kind, name: item.name, active: !item.active } });
      setNotice(`${item.name} is now ${item.active ? "hidden from" : "visible in"} the storefront navigation.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function remove(item: Item) {
    if (!window.confirm(`Delete ${item.name}? Products must be moved first if it is in use.`)) return;
    try {
      await api(`/api/taxonomy?kind=${kind}&name=${encodeURIComponent(item.name)}`, { method: "DELETE" });
      setNotice(`${item.name} deleted.`);
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function move(item: Item, direction: -1 | 1) {
    const siblings = list
      .filter(entry => (entry.parent || "") === (item.parent || ""))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
    const index = siblings.findIndex(entry => entry.name === item.name);
    const swapWith = siblings[index + direction];
    if (!swapWith) return;
    try {
      await api("/api/taxonomy", {
        method: "PATCH",
        json: { kind, name: item.name, order: siblings.indexOf(swapWith) },
      });
      await api("/api/taxonomy", {
        method: "PATCH",
        json: { kind, name: swapWith.name, order: siblings.indexOf(item) },
      });
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  if (loading && !data) return <Loading label="Loading categories" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  const activeCount = list.filter(item => item.active).length;
  const assigned = kind === "category"
    ? roots.reduce((sum, root) => {
        const rootCount = root.count || 0;
        return sum + rootCount;
      }, 0)
    : list.reduce((sum, item) => sum + (item.count || 0), 0);

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Counts come from the live catalogue using the same rules as the storefront filters. Hiding an item removes it
          from navigation without touching its products.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button type="button" className="adm-btn" onClick={startCreate}>
            <Icon name="plus" size={14} /> New {kind}
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/cannot|still|exist|already|failed|error/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat
          label={kind === "category" ? "Categories" : "Collections"}
          value={list.length}
          icon="grid"
          foot={`${activeCount} visible in navigation`}
        />
        {kind === "category" ? (
          <Stat label="Subcategories" value={subcategories.length} icon="layout" foot="One level deep" />
        ) : (
          <Stat label="Products in collections" value={assigned} icon="bag" foot="Across all collections" />
        )}
        <Stat
          label="Hidden"
          value={list.length - activeCount}
          icon="eye"
          foot={list.length - activeCount ? "Kept out of the storefront" : "Everything is visible"}
        />
        <Stat label="In use" value={list.filter(item => (item.count || 0) > 0).length} icon="check" foot="Items with products" />
      </div>

      <Card
        title={kind === "category" ? "Categories & subcategories" : "Collections"}
        subtitle="Use the arrows to change storefront order"
        tools={
          <div className="adm-inline">
            <SearchBox value={query} onChange={setQuery} placeholder="Search…" />
            <div className="adm-tabs">
              <button type="button" className={`adm-tab ${kind === "category" ? "is-active" : ""}`} onClick={() => setKind("category")}>
                Categories
              </button>
              <button type="button" className={`adm-tab ${kind === "collection" ? "is-active" : ""}`} onClick={() => setKind("collection")}>
                Collections
              </button>
            </div>
          </div>
        }
      >
        {grouped.length ? (
          <div className="adm-scroll">
            <table className="adm-table" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="adm-hide-sm">Image</th>
                  <th className="num">Products</th>
                  <th>Visible</th>
                  <th className="adm-hide-sm">Order</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {grouped.map(group => (
                  <Rows
                    key={group.root.name}
                    group={group}
                    kind={kind}
                    onEdit={startEdit}
                    onToggle={toggle}
                    onDelete={remove}
                    onMove={move}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="grid"
            title={query ? "Nothing matches that search" : `No ${kind === "category" ? "categories" : "collections"} yet`}
            text={query ? "Clear the search to see everything." : "Add one to organise the catalogue."}
            action={
              <button type="button" className="adm-btn" onClick={startCreate}>
                <Icon name="plus" size={14} /> New {kind}
              </button>
            }
          />
        )}
      </Card>

      <div className="adm-note">
        <strong>Subcategories</strong> appear indented under their parent and can be assigned to products in the Products
        editor. A category with products or subcategories cannot be deleted — hide it instead.
      </div>

      <Modal
        open={open}
        title={editing ? `Edit ${kind}` : `New ${kind}`}
        subtitle={
          kind === "category"
            ? "Category names feed the shop filters and product forms."
            : "Collections power the storefront collection rows."
        }
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void save()} disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Create"}
            </button>
          </>
        }
      >
        {formError ? <Notice kind="error">{formError}</Notice> : null}
        <div className="adm-form-grid" style={{ marginTop: formError ? 12 : 0 }}>
          <Field label="Name" span>
            <input className="adm-input" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
          </Field>
          {kind === "category" ? (
            <Field
              label="Parent category"
              span
              hint={editing ? "Moving a parent with children is blocked until the children are moved." : "Leave blank for a top-level category."}
            >
              <select className="adm-select" value={form.parent} onChange={event => setForm({ ...form, parent: event.target.value })}>
                <option value="">Top level</option>
                {roots
                  .filter(item => item.name !== editing?.name)
                  .map(item => (
                    <option key={item.name} value={item.name}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </Field>
          ) : null}
          <Field label="Image" span hint="Upload a JPG, PNG or WebP up to 5 MB, or paste an image URL. Shown on the homepage tile for this item.">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                className="adm-input"
                style={{ flex: "1 1 220px" }}
                value={form.image}
                onChange={event => setForm({ ...form, image: event.target.value })}
                placeholder="https://…"
              />
              <label
                className="adm-btn"
                style={{ cursor: uploading ? "wait" : "pointer", margin: 0, opacity: uploading ? 0.6 : 1 }}
              >
                {uploading ? "Uploading…" : "Upload image"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  style={{ display: "none" }}
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void uploadImage(file);
                  }}
                />
              </label>
            </div>
          </Field>
          <Field label="Description" span>
            <textarea
              className="adm-textarea"
              style={{ minHeight: 70 }}
              value={form.description}
              onChange={event => setForm({ ...form, description: event.target.value })}
            />
          </Field>
        </div>
        {editing ? (
          <div style={{ marginTop: 12 }}>
            <Toggle
              checked={form.active}
              onChange={next => setForm({ ...form, active: next })}
              label={form.active ? "Visible in storefront navigation" : "Hidden from storefront navigation"}
            />
          </div>
        ) : null}
      </Modal>
    </>
  );
}

function Rows({
  group,
  kind,
  onEdit,
  onToggle,
  onDelete,
  onMove,
}: {
  group: { root: Item; children: Item[]; showRoot: boolean };
  kind: Kind;
  onEdit: (item: Item) => void;
  onToggle: (item: Item) => void;
  onDelete: (item: Item) => void;
  onMove: (item: Item, direction: -1 | 1) => void;
}) {
  const all = group.showRoot ? [group.root, ...group.children] : group.children;
  return (
    <>
      {all.map((item, index) => {
        const isChild = Boolean(item.parent);
        const canUp = index > 0;
        const canDown = index < all.length - 1;
        return (
          <tr key={item.name}>
            <td>
              <div style={{ paddingLeft: isChild ? 20 : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  {isChild ? <span style={{ color: "#b9a79c" }}>↳</span> : null}
                  <span style={{ fontWeight: isChild ? 400 : 600 }}>{item.name}</span>
                </div>
                <div className="adm-sub">
                  /{item.slug}
                  {isChild ? ` · in ${item.parent}` : ""}
                </div>
              </div>
            </td>
            <td className="adm-hide-sm">
              {item.image ? (
                <img className="adm-thumb" style={{ width: 40, height: 40 }} src={item.image} alt="" loading="lazy" />
              ) : (
                <span className="adm-thumb" style={{ width: 40, height: 40, display: "grid", placeItems: "center" }}>
                  <Icon name="image" size={13} />
                </span>
              )}
            </td>
            <td className="num">
              <Badge tone={(item.count || 0) > 0 ? "neutral" : "warn"}>{item.count || 0}</Badge>
            </td>
            <td>
              <Badge tone={item.active ? "good" : "neutral"}>{item.active ? "Visible" : "Hidden"}</Badge>
            </td>
            <td className="adm-hide-sm">
              <div className="adm-row-actions" style={{ justifyContent: "flex-start" }}>
                <button type="button" className="adm-btn icon" disabled={!canUp} onClick={() => onMove(item, -1)} aria-label="Move up">
                  <Icon name="up" size={12} />
                </button>
                <button type="button" className="adm-btn icon" disabled={!canDown} onClick={() => onMove(item, 1)} aria-label="Move down">
                  <Icon name="down" size={12} />
                </button>
              </div>
            </td>
            <td>
              <div className="adm-row-actions">
                <button type="button" className="adm-btn icon" onClick={() => onEdit(item)} aria-label={`Edit ${item.name}`} title="Edit">
                  <Icon name="edit" size={13} />
                </button>
                <button
                  type="button"
                  className="adm-btn icon"
                  onClick={() => onToggle(item)}
                  aria-label={item.active ? `Hide ${item.name}` : `Show ${item.name}`}
                  title={item.active ? "Hide" : "Show"}
                >
                  <Icon name={item.active ? "eye" : "ban"} size={13} />
                </button>
                <button type="button" className="adm-btn icon" onClick={() => onDelete(item)} aria-label={`Delete ${item.name}`} title="Delete">
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
