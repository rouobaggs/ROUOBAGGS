"use client";

import { useMemo, useState } from "react";
import type { Banner, InstagramSettings, SiteSettings } from "@/lib/admin/types";
import type { Founder } from "@/lib/founder";
import ImageUploader from "@/components/admin/ImageUploader";
import SaleBannerEditor from "@/components/admin/SaleBannerEditor";
import {
  Badge,
  Card,
  Field,
  Icon,
  Loading,
  Notice,
  Toggle,
  api,
  errorText,
  money,
  useApi,
} from "@/components/admin/ui";

type ProductLite = {
  id: number;
  name: string;
  image: string;
  price: number;
  category: string;
  active: boolean;
};

type CollectionItem = { name: string; slug: string; active: boolean; order?: number; count?: number };
type Payload = { settings: SiteSettings; products: ProductLite[]; collections: CollectionItem[] };
type Tab = "homepage" | "side" | "sale" | "instagram" | "founder" | "about" | "footer" | "brand" | "collections";
type Notify = (message: string, kind?: "ok" | "error") => void;

// The loader owns fetching and the editor owns the form. The editor initialises
// its state from props, so no effect has to copy server data into state, and a
// failed load is reported before any field is rendered.
export default function Content() {
  const content = useApi<Payload>("/api/admin/content");
  const founderApi = useApi<{ founder: Founder }>("/api/founder");

  if (content.loading && !content.data) return <Loading label="Loading storefront content" />;
  if (!content.data) return <Notice kind="error">{content.error || "Content could not be loaded."}</Notice>;
  if (founderApi.loading && !founderApi.data) return <Loading label="Loading founder story" />;

  return (
    <ContentEditor
      payload={content.data}
      founder={founderApi.data?.founder}
      loading={content.loading}
      onRefresh={async () => {
        await content.reload();
        await founderApi.reload();
      }}
    />
  );
}

function ContentEditor({
  payload,
  founder: founderFromServer,
  loading,
  onRefresh,
}: {
  payload: Payload;
  founder?: Founder;
  loading: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>("homepage");
  const [announcement, setAnnouncement] = useState(payload.settings.announcement);
  const [logo, setLogo] = useState(payload.settings.logo || "");
  const [banners, setBanners] = useState<Banner[]>(payload.settings.banners);
  const [sideBanners, setSideBanners] = useState<Banner[]>(payload.settings.sideBanners || []);
  const [instagram, setInstagram] = useState<InstagramSettings>(
    payload.settings.instagram || { title: "The ROUO edit", handle: "@rouo", caption: "", images: [] },
  );
  const [featured, setFeatured] = useState<number[]>(payload.settings.featured || []);
  const [about, setAbout] = useState(payload.settings.about);
  const [contact, setContact] = useState(payload.settings.contact);
  const [footer, setFooter] = useState(payload.settings.footer);
  const [founder, setFounder] = useState<Founder>(
    founderFromServer || { name: "", designation: "", quote: "", image: "" },
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"ok" | "error">("ok");
  const showNotice: Notify = (message, kind) => {
    setNotice(message);
    setNoticeKind(kind || (/failed|error|valid|must|maximum|at least|nothing|cannot|larger|only|up to/i.test(message) ? "error" : "ok"));
  };

  const products = payload.products;
  const collections = useMemo(
    () => [...payload.collections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)),
    [payload],
  );

  async function save(body: Record<string, unknown>, message: string) {
    setBusy(true);
    try {
      await api("/api/admin/content", { method: "PATCH", json: body });
      showNotice(message, "ok");
      await onRefresh();
    } catch (cause) {
      showNotice(errorText(cause), "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveFounder() {
    setBusy(true);
    try {
      await api("/api/founder", { method: "PATCH", json: founder });
      showNotice("Founder story saved. The homepage uses it immediately.", "ok");
      await onRefresh();
    } catch (cause) {
      showNotice(errorText(cause), "error");
    } finally {
      setBusy(false);
    }
  }

  function patchBanner(index: number, patch: Partial<Banner>) {
    setBanners(current => current.map((banner, i) => (i === index ? { ...banner, ...patch } : banner)));
  }

  function addBanner() {
    if (banners.length >= 10) return showNotice("Ten hero slides is the maximum. Remove one to add another.", "error");
    setBanners(current => [
      ...current,
      {
        id: `BNR-${Date.now().toString(36).toUpperCase()}`,
        eyebrow: "",
        title: "",
        subtitle: "",
        image: "",
        href: "/shop",
        active: true,
      },
    ]);
  }

  function patchSideBanner(index: number, patch: Partial<Banner>) {
    setSideBanners(current => current.map((banner, i) => (i === index ? { ...banner, ...patch } : banner)));
  }

  function addSideBanner() {
    if (sideBanners.length >= 6) return showNotice("Six side banners is the maximum. Remove one to add another.", "error");
    setSideBanners(current => [
      ...current,
      {
        id: `SIDE-${Date.now().toString(36).toUpperCase()}`,
        eyebrow: "",
        title: "",
        subtitle: "",
        image: "",
        href: "/shop",
        active: true,
      },
    ]);
  }

  async function toggleCollection(item: CollectionItem) {
    try {
      await api("/api/taxonomy", { method: "PATCH", json: { kind: "collection", name: item.name, active: !item.active } });
      setNotice(`${item.name} is now ${item.active ? "hidden from" : "visible in"} the storefront.`);
      await onRefresh();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  async function moveCollection(item: CollectionItem, direction: -1 | 1) {
    const index = collections.findIndex(entry => entry.name === item.name);
    const swapWith = collections[index + direction];
    if (!swapWith) return;
    try {
      await api("/api/taxonomy", { method: "PATCH", json: { kind: "collection", name: item.name, order: index + direction } });
      await api("/api/taxonomy", { method: "PATCH", json: { kind: "collection", name: swapWith.name, order: index } });
      await onRefresh();
    } catch (cause) {
      setNotice(errorText(cause));
    }
  }

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          These fields are read by the live storefront: the announcement bar, hero banner, sale banner slot, edit row,
          founder note, about page, contact details and footer.
        </p>
        <div className="adm-page-actions">
          <a className="adm-btn ghost" href="/" target="_blank" rel="noreferrer">
            <Icon name="external" size={14} /> View store
          </a>
          <button type="button" className="adm-btn ghost" onClick={() => void onRefresh()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      {notice ? <Notice kind={noticeKind}>{notice}</Notice> : null}

      <div className="adm-toolbar">
        <div className="adm-tabs">
          {(
            [
              ["homepage", "Hero & homepage"],
              ["side", "Side banners"],
              ["sale", "Sale Banner"],
              ["instagram", "Instagram"],
              ["founder", "Founder"],
              ["about", "About & contact"],
              ["footer", "Footer"],
              ["brand", "Brand & logo"],
              ["collections", "Collections"],
            ] as [Tab, string][]
          ).map(([value, label]) => (
            <button key={value} type="button" className={`adm-tab ${tab === value ? "is-active" : ""}`} onClick={() => setTab(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "homepage" ? (
        <div className="adm-stack">
          <Card title="Announcement bar" subtitle="The dark strip above the header on every page">
            <Field label="Text" hint="Keep it short; around 70 characters fits a phone.">
              <input className="adm-input" value={announcement} onChange={event => setAnnouncement(event.target.value)} maxLength={200} />
            </Field>
            <div style={{ marginTop: 10, textAlign: "right" }}>
              <button type="button" className="adm-btn sm" disabled={busy} onClick={() => void save({ announcement }, "Announcement updated.")}>
                Save announcement
              </button>
            </div>
          </Card>

          <Card
            title="Hero carousel"
            subtitle="Every active slide with an uploaded image rotates in the full-bleed homepage hero. Upload three or more for the full slider."
            tools={
              <button type="button" className="adm-btn sm ghost" onClick={addBanner}>
                <Icon name="plus" size={12} /> Add slide
              </button>
            }
          >
            <div className="adm-stack">
              {banners.map((banner, index) => (
                <div key={banner.id} className="adm-card" style={{ boxShadow: "none" }}>
                  <div className="adm-card-body" style={{ paddingTop: 14 }}>
                    <div className="adm-inline" style={{ marginBottom: 10 }}>
                      <Badge tone={banner.active ? "good" : "neutral"}>{banner.active ? "Active" : "Hidden"}</Badge>
                      <span className="adm-mini">Slide {index + 1}</span>
                      <span className="adm-right">
                        <Toggle checked={banner.active} onChange={next => patchBanner(index, { active: next })} label="Show" />
                        <button
                          type="button"
                          className="adm-btn icon"
                          onClick={() => setBanners(current => current.filter((_, i) => i !== index))}
                          aria-label="Remove slide"
                          style={{ marginLeft: 8 }}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </span>
                    </div>
                    <div className="adm-form-grid">
                      <Field label="Eyebrow" hint="Small label above the headline.">
                        <input
                          className="adm-input"
                          value={banner.eyebrow || ""}
                          onChange={event => patchBanner(index, { eyebrow: event.target.value })}
                          placeholder="THE NEW COLLECTION"
                          maxLength={60}
                        />
                      </Field>
                      <Field label="Title">
                        <input className="adm-input" value={banner.title} onChange={event => patchBanner(index, { title: event.target.value })} placeholder="Carry your style." />
                      </Field>
                      <Field label="Button link">
                        <input className="adm-input" value={banner.href} onChange={event => patchBanner(index, { href: event.target.value })} placeholder="/shop" />
                      </Field>
                      <Field label="Subtitle" span>
                        <input className="adm-input" value={banner.subtitle} onChange={event => patchBanner(index, { subtitle: event.target.value })} />
                      </Field>
                      <Field
                        label="Slide photo"
                        span
                        hint="Upload from this device. Landscape photos (1600px or wider) look best behind the headline."
                      >
                        <ImageUploader
                          value={banner.image ? [banner.image] : []}
                          onChange={next => patchBanner(index, { image: next[0] || "" })}
                          folder="content"
                          maxFiles={1}
                          label="hero slide photo"
                          primaryLabel="Slide"
                          notify={showNotice}
                        />
                      </Field>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 12, textAlign: "right" }}>
              <button
                type="button"
                className="adm-btn"
                disabled={busy}
                onClick={() => void save({ banners }, "Hero carousel saved. The homepage slider is updated.")}
              >
                Save hero carousel
              </button>
            </div>
          </Card>

          <Card title="Featured products" subtitle="Pinned first in the homepage “New favourites” row (up to 8)">
            <div className="adm-stack" style={{ gap: 6 }}>
              {products.map(product => {
                const selected = featured.includes(product.id);
                return (
                  <label key={product.id} className="adm-check" style={{ justifyContent: "flex-start", padding: "6px 4px", borderBottom: "1px solid #f0e6dd" }}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() =>
                        setFeatured(current =>
                          selected ? current.filter(id => id !== product.id) : current.length >= 8 ? current : [...current, product.id],
                        )
                      }
                    />
                    {product.image ? <img src={product.image} alt="" style={{ width: 30, height: 36, objectFit: "cover", borderRadius: 6 }} /> : null}
                    <span>{product.name}</span>
                    <span className="adm-mini">{product.category}</span>
                    <span className="adm-right adm-mini">
                      {money(product.price)}
                      {!product.active ? " · hidden" : ""}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="adm-inline" style={{ marginTop: 12 }}>
              <span className="adm-mini">{featured.length} of 8 selected</span>
              <button
                type="button"
                className="adm-btn ghost sm"
                onClick={() => setFeatured([])}
                disabled={!featured.length}
              >
                Clear
              </button>
              <button type="button" className="adm-btn sm" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => void save({ featured }, "Featured products updated.")}>
                Save featured
              </button>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "side" ? (
        <Card
          title="Main side banners"
          subtitle="Editorial photo tiles shown below the category carousel. Leave empty to feature your collections automatically."
          tools={
            <button type="button" className="adm-btn sm ghost" onClick={addSideBanner}>
              <Icon name="plus" size={12} /> Add banner
            </button>
          }
        >
          {sideBanners.length === 0 ? (
            <p className="adm-hint" style={{ margin: "0 0 12px" }}>
              No side banners yet. The homepage currently builds these tiles from your first two collections; add banners to
              take full control of the photos and copy.
            </p>
          ) : null}
          <div className="adm-stack">
            {sideBanners.map((banner, index) => (
              <div key={banner.id} className="adm-card" style={{ boxShadow: "none" }}>
                <div className="adm-card-body" style={{ paddingTop: 14 }}>
                  <div className="adm-inline" style={{ marginBottom: 10 }}>
                    <Badge tone={banner.active ? "good" : "neutral"}>{banner.active ? "Active" : "Hidden"}</Badge>
                    <span className="adm-mini">Side banner {index + 1}</span>
                    <span className="adm-right">
                      <Toggle checked={banner.active} onChange={next => patchSideBanner(index, { active: next })} label="Show" />
                      <button
                        type="button"
                        className="adm-btn icon"
                        onClick={() => setSideBanners(current => current.filter((_, i) => i !== index))}
                        aria-label="Remove side banner"
                        style={{ marginLeft: 8 }}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </span>
                  </div>
                  <div className="adm-form-grid">
                    <Field label="Eyebrow" hint="Small label above the title.">
                      <input
                        className="adm-input"
                        value={banner.eyebrow || ""}
                        onChange={event => patchSideBanner(index, { eyebrow: event.target.value })}
                        placeholder="THE EVERYDAY EDIT"
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Title">
                      <input className="adm-input" value={banner.title} onChange={event => patchSideBanner(index, { title: event.target.value })} placeholder="Softly structured" />
                    </Field>
                    <Field label="Button link">
                      <input className="adm-input" value={banner.href} onChange={event => patchSideBanner(index, { href: event.target.value })} placeholder="/shop?collection=Signature" />
                    </Field>
                    <Field label="Subtitle" span>
                      <input className="adm-input" value={banner.subtitle} onChange={event => patchSideBanner(index, { subtitle: event.target.value })} />
                    </Field>
                    <Field label="Banner photo" span hint="Upload from this device. Two banners sit side by side; three or more wrap neatly.">
                      <ImageUploader
                        value={banner.image ? [banner.image] : []}
                        onChange={next => patchSideBanner(index, { image: next[0] || "" })}
                        folder="content"
                        maxFiles={1}
                        label="side banner photo"
                        primaryLabel="Banner"
                        notify={showNotice}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button
              type="button"
              className="adm-btn"
              disabled={busy}
              onClick={() => void save({ sideBanners }, "Side banners saved. The homepage is updated.")}
            >
              Save side banners
            </button>
          </div>
        </Card>
      ) : null}

      {tab === "instagram" ? (
        <Card title="Instagram gallery" subtitle="The editorial photo grid on the homepage. With no photos uploaded, product photography fills the grid automatically.">
          <div className="adm-form-grid">
            <Field label="Section title">
              <input
                className="adm-input"
                value={instagram.title}
                onChange={event => setInstagram({ ...instagram, title: event.target.value })}
                placeholder="The ROUO edit"
                maxLength={80}
              />
            </Field>
            <Field label="Handle" hint="Shown on the tiles and follow link.">
              <input
                className="adm-input"
                value={instagram.handle}
                onChange={event => setInstagram({ ...instagram, handle: event.target.value })}
                placeholder="@rouo"
                maxLength={40}
              />
            </Field>
            <Field label="Caption" span>
              <input
                className="adm-input"
                value={instagram.caption}
                onChange={event => setInstagram({ ...instagram, caption: event.target.value })}
                maxLength={220}
              />
            </Field>
            <Field label="Gallery photos" span hint="Upload up to six photos from this device. They fill the grid in order. The follow button uses the Instagram URL from the Footer tab.">
              <ImageUploader
                value={instagram.images}
                onChange={next => setInstagram({ ...instagram, images: next })}
                folder="content"
                maxFiles={6}
                label="Instagram photo"
                primaryLabel="First tile"
                notify={showNotice}
              />
            </Field>
          </div>
          <div style={{ marginTop: 14, textAlign: "right" }}>
            <button
              type="button"
              className="adm-btn"
              disabled={busy}
              onClick={() => void save({ instagram }, "Instagram gallery saved. The homepage is updated.")}
            >
              Save Instagram gallery
            </button>
          </div>
        </Card>
      ) : null}

      {tab === "sale" ? (
        // Keyed on the stored banner so a save + refresh remounts the editor
        // with the values the server actually persisted.
        <SaleBannerEditor
          key={JSON.stringify(payload.settings.saleBanner)}
          initial={payload.settings.saleBanner}
          onSaved={async message => {
            setNotice(message);
            await onRefresh();
          }}
        />
      ) : null}

      {tab === "founder" ? (
        <Card title="Founder story" subtitle="Photo, name and quote on the homepage">
          <div className="adm-form-grid">
            <Field label="Name">
              <input className="adm-input" value={founder.name} onChange={event => setFounder({ ...founder, name: event.target.value })} />
            </Field>
            <Field label="Designation">
              <input className="adm-input" value={founder.designation} onChange={event => setFounder({ ...founder, designation: event.target.value })} />
            </Field>
            <Field label="Quote" span>
              <textarea className="adm-textarea" value={founder.quote} onChange={event => setFounder({ ...founder, quote: event.target.value })} maxLength={600} />
            </Field>
            <Field label="Founder photo" span hint="Upload a portrait from this device. It appears beside the founder's note on the homepage.">
              <ImageUploader
                value={founder.image ? [founder.image] : []}
                onChange={next => setFounder({ ...founder, image: next[0] || "" })}
                folder="content"
                maxFiles={1}
                label="founder photo"
                primaryLabel="Photo"
                notify={showNotice}
              />
            </Field>
          </div>
          <div style={{ marginTop: 14, textAlign: "right" }}>
            <button type="button" className="adm-btn" disabled={busy} onClick={() => void saveFounder()}>
              Save founder story
            </button>
          </div>
        </Card>
      ) : null}

      {tab === "about" ? (
        <div className="adm-grid-2">
          <Card title="About ROUO" subtitle="Shown on /about">
            <textarea className="adm-textarea" style={{ minHeight: 180 }} value={about} onChange={event => setAbout(event.target.value)} maxLength={2000} />
            <div style={{ marginTop: 10, textAlign: "right" }}>
              <button type="button" className="adm-btn sm" disabled={busy} onClick={() => void save({ about }, "About page updated.")}>
                Save about
              </button>
            </div>
          </Card>
          <Card title="Contact details" subtitle="Shown on /contact and the about page">
            <div className="adm-stack" style={{ gap: 10 }}>
              <Field label="Email">
                <input className="adm-input" type="email" value={contact.email} onChange={event => setContact({ ...contact, email: event.target.value })} />
              </Field>
              <Field label="Phone">
                <input className="adm-input" value={contact.phone} onChange={event => setContact({ ...contact, phone: event.target.value })} />
              </Field>
              <Field label="Address">
                <input className="adm-input" value={contact.address} onChange={event => setContact({ ...contact, address: event.target.value })} />
              </Field>
              <Field label="Hours">
                <input className="adm-input" value={contact.hours} onChange={event => setContact({ ...contact, hours: event.target.value })} />
              </Field>
            </div>
            <div style={{ marginTop: 12, textAlign: "right" }}>
              <button type="button" className="adm-btn sm" disabled={busy} onClick={() => void save({ contact }, "Contact details updated.")}>
                Save contact
              </button>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "footer" ? (
        <Card title="Footer" subtitle="Tagline and social link in the storefront footer">
          <div className="adm-form-grid">
            <Field label="Tagline" span>
              <input className="adm-input" value={footer.tagline} onChange={event => setFooter({ ...footer, tagline: event.target.value })} />
            </Field>
            <Field label="Instagram URL" span hint="Leave blank to hide the link.">
              <input className="adm-input" value={footer.instagram} onChange={event => setFooter({ ...footer, instagram: event.target.value })} />
            </Field>
          </div>
          <div style={{ marginTop: 14, textAlign: "right" }}>
            <button type="button" className="adm-btn" disabled={busy} onClick={() => void save({ footer }, "Footer updated.")}>
              Save footer
            </button>
          </div>
        </Card>
      ) : null}

      {tab === "brand" ? (
        <div className="adm-stack">
          <Card
            title="Brand logo"
            subtitle="Shown in the storefront header, footer, ROUO Assistant header and floating launcher. Leave empty to use the ROUO wordmark."
          >
            <ImageUploader
              value={logo ? [logo] : []}
              onChange={next => setLogo(next[0] || "")}
              folder="brand"
              maxFiles={1}
              label="brand logo"
              primaryLabel="Logo"
              notify={showNotice}
            />
            <div className="adm-logo-preview" aria-label="Logo preview">
              <span className="adm-mini">Header preview</span>
              <div className="adm-logo-preview-bar">
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="ROUO logo preview" />
                ) : (
                  <span className="adm-logo-wordmark">ROUO</span>
                )}
                <span className="adm-logo-preview-links" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </div>
            <div style={{ marginTop: 14, textAlign: "right" }}>
              <button
                type="button"
                className="adm-btn"
                disabled={busy}
                onClick={() => void save({ logo }, logo ? "Brand logo saved. The header, footer and ROUO Assistant are updated." : "Logo cleared. The ROUO wordmark is back in the header, footer and assistant.")}
              >
                Save brand logo
              </button>
            </div>
          </Card>
          <div className="adm-note">
            <strong>Tip:</strong> a transparent PNG or WebP with a wide wordmark (roughly 3:1) works best in the header.
            Landscape photos with a logo centred on a plain background also crop cleanly.
          </div>
        </div>
      ) : null}

      {tab === "collections" ? (
        <Card title="Collections row" subtitle="Order and visibility of the homepage collection row.">
          {collections.length ? (
            <div className="adm-scroll">
              <table className="adm-table" style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th>Collection</th>
                    <th className="num">Products</th>
                    <th>Visible</th>
                    <th>Order</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {collections.map((item, index) => (
                    <tr key={item.name}>
                      <td>{item.name}</td>
                      <td className="num">{item.count ?? "—"}</td>
                      <td>
                        <Badge tone={item.active ? "good" : "neutral"}>{item.active ? "Visible" : "Hidden"}</Badge>
                      </td>
                      <td>#{index + 1}</td>
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="adm-btn icon" disabled={index === 0} onClick={() => void moveCollection(item, -1)} aria-label="Move up">
                            <Icon name="up" size={12} />
                          </button>
                          <button
                            type="button"
                            className="adm-btn icon"
                            disabled={index === collections.length - 1}
                            onClick={() => void moveCollection(item, 1)}
                            aria-label="Move down"
                          >
                            <Icon name="down" size={12} />
                          </button>
                          <Toggle checked={item.active} onChange={() => void toggleCollection(item)} label="" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="adm-hint" style={{ margin: 0 }}>
              No collections yet. Create them under Categories → Collections.
            </p>
          )}
        </Card>
      ) : null}
    </>
  );
}
