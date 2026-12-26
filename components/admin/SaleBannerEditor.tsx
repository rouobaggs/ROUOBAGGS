"use client";

import { useMemo, useState } from "react";
import { SaleBannerStrip } from "@/components/Storefront";
import { Badge, Card, Field, Notice, Toggle, api, dateTime, errorText } from "@/components/admin/ui";
import {
  DEFAULT_SALE_BANNER,
  SALE_BANNER_LAYOUTS,
  SALE_BANNER_LAYOUT_KEYS,
  SALE_BANNER_LIMITS,
  SALE_BANNER_SOURCE_LABELS,
  SALE_BANNER_THEMES,
  SALE_BANNER_THEME_KEYS,
  normalizeSaleBanner,
  type SaleBanner,
  type SaleBannerLayout,
  type SaleBannerSource,
  type SaleBannerTheme,
} from "@/lib/sale-banner";

// Admin editor for the homepage sale banner (the full-width strip directly
// below the hero). The draft lives here until the admin saves; the preview is
// rendered with the real storefront component, so what you see is what the
// homepage will show. Copy can be generated with Gemini from a short brief
// (POST /api/admin/sale-banner); the server falls back to the on-brand template
// generator when the key is missing, and says so in the note.

type GeneratedSource = Exclude<SaleBannerSource, "manual">;

type GenerateResponse = {
  banner: SaleBanner;
  source: GeneratedSource;
  configured: boolean;
  degraded?: boolean;
  model?: string;
  note: string;
};

type Meta = {
  source: GeneratedSource;
  configured: boolean;
  degraded: boolean;
  model?: string;
  note: string;
};

const LAYOUT_SHORT: Record<SaleBannerLayout, string> = {
  editorial: "Editorial",
  split: "Split",
  ticker: "Ticker",
};

const BANNER_KEYS: (keyof SaleBanner)[] = [
  "active",
  "eyebrow",
  "title",
  "discount",
  "description",
  "ctaLabel",
  "ctaHref",
  "couponCode",
  "theme",
  "layout",
  "source",
  "generatedAt",
];

const bannerDiffers = (a: SaleBanner, b: SaleBanner) => BANNER_KEYS.some(key => a[key] !== b[key]);

function Sparkle() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
    </svg>
  );
}

export default function SaleBannerEditor({
  initial,
  onSaved,
}: {
  initial: SaleBanner;
  onSaved: (message: string) => Promise<void> | void;
}) {
  // `saved` is what the server currently holds; the parent remounts this
  // component (keyed on the stored banner) after every save, so both start
  // from the same values on each mount.
  const saved = useMemo(() => normalizeSaleBanner(initial), [initial]);
  const [draft, setDraft] = useState<SaleBanner>(() => normalizeSaleBanner(initial));
  const [brief, setBrief] = useState("");
  const [genTheme, setGenTheme] = useState("");
  const [genLayout, setGenLayout] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [meta, setMeta] = useState<Meta | null>(null);

  const busy = generating || saving;
  const dirty = bannerDiffers(draft, saved);

  // Only fields the admin has already changed by hand are sent as "working"
  // copy, so untouched defaults never stop the generator from writing fresh
  // words for the brief.
  const workingTitle = draft.title !== DEFAULT_SALE_BANNER.title;
  const workingDiscount = draft.discount !== DEFAULT_SALE_BANNER.discount;
  const workingDescription = draft.description !== DEFAULT_SALE_BANNER.description;
  const workingCta = draft.ctaLabel !== DEFAULT_SALE_BANNER.ctaLabel;
  const canGenerate = !busy && (brief.trim().length > 0 || workingTitle || workingDiscount);

  const tokens = SALE_BANNER_THEMES[draft.theme] || SALE_BANNER_THEMES.espresso;

  // The storefront component hides itself unless the banner is active and has a
  // headline; the preview forces both so an unfinished draft is still visible.
  const preview = useMemo<SaleBanner>(
    () => ({
      ...draft,
      active: true,
      title: draft.title.trim() || "Your headline appears here",
    }),
    [draft],
  );

  function patch(next: Partial<SaleBanner>) {
    setDraft(current => ({ ...current, ...next }));
  }

  async function generate() {
    if (!canGenerate) return;
    setGenerating(true);
    setNotice("");
    try {
      const json: Record<string, string> = {
        brief: brief.trim(),
        ctaHref: draft.ctaHref,
        couponCode: draft.couponCode,
        theme: genTheme,
        layout: genLayout,
      };
      if (workingTitle) json.title = draft.title;
      if (workingDiscount) json.discount = draft.discount;
      if (workingDescription) json.description = draft.description;
      if (workingCta) json.ctaLabel = draft.ctaLabel;

      const res = await api<GenerateResponse>("/api/admin/sale-banner", { method: "POST", json });
      const generated = normalizeSaleBanner(res.banner);
      // Keep the admin's ON/OFF choice; everything else comes from the draft.
      setDraft(current => ({ ...generated, active: current.active }));
      setMeta({
        source: res.source,
        configured: res.configured,
        degraded: Boolean(res.degraded),
        model: res.model,
        note: res.note,
      });
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setGenerating(false);
    }
  }

  async function save() {
    if (busy || !dirty) return;
    setSaving(true);
    setNotice("");
    try {
      const payload = normalizeSaleBanner(draft);
      await api("/api/admin/content", { method: "PATCH", json: { saleBanner: payload } });
      await onSaved(
        payload.active
          ? "Sale banner published. It now renders directly below the hero on the homepage."
          : "Sale banner saved as hidden. The homepage slot stays empty while the toggle is off.",
      );
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="adm-stack adm-sb-editor">
      {notice ? <Notice kind="error">{notice}</Notice> : null}

      <Card
        title="Homepage sale banner"
        subtitle="A full-width strip directly below the hero. While it is off, the homepage renders nothing in that slot."
        tools={
          <div className="adm-sb-status">
            <Badge tone={saved.active ? "good" : "neutral"}>{saved.active ? "Live on homepage" : "Hidden"}</Badge>
            <span className="adm-mini">
              {SALE_BANNER_SOURCE_LABELS[saved.source]}
              {saved.generatedAt ? ` · ${dateTime(saved.generatedAt)}` : ""}
            </span>
          </div>
        }
      >
        <div className="adm-inline adm-sb-publish">
          <Toggle
            checked={draft.active}
            onChange={next => patch({ active: next })}
            label={draft.active ? "Show on homepage" : "Off"}
            disabled={busy}
          />
          <span className="adm-mini adm-sb-publish-hint">
            {draft.active
              ? "The banner appears directly below the hero as soon as you save."
              : "Nothing renders on the homepage while this is off. Your copy is kept for later."}
          </span>
          <span className="adm-right adm-inline">
            {dirty ? <span className="adm-sb-dirty">Unsaved changes</span> : null}
            <button type="button" className="adm-btn dark" onClick={() => void save()} disabled={busy || !dirty}>
              {saving ? "Saving…" : draft.active ? "Save & publish" : "Save as hidden"}
            </button>
          </span>
        </div>
      </Card>

      <div className="adm-sb-layout">
        <div className="adm-stack">
          <Card
            title="Generate Banner with Gemini"
            subtitle="Describe the offer in a line. Gemini writes the copy and picks a palette theme and layout from the ROUO palette."
          >
            <div className="adm-stack" style={{ gap: 12 }}>
              <Field
                label="Campaign brief"
                hint="For example: “Festive week — flat 20% off all handbags, code CHRISTMAS2026. Warm and elegant.”"
              >
                <textarea
                  className="adm-textarea"
                  rows={3}
                  value={brief}
                  maxLength={400}
                  onChange={event => setBrief(event.target.value)}
                  placeholder="Festive week: 20% off everything, code CHRISTMAS2026, warm and elegant tone…"
                  disabled={busy}
                />
              </Field>

              <div className="adm-form-grid">
                <Field label="Theme">
                  <select className="adm-select" value={genTheme} onChange={event => setGenTheme(event.target.value)} disabled={busy}>
                    <option value="">Auto — let Gemini choose</option>
                    {SALE_BANNER_THEME_KEYS.map(key => (
                      <option key={key} value={key}>
                        {SALE_BANNER_THEMES[key].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Layout">
                  <select className="adm-select" value={genLayout} onChange={event => setGenLayout(event.target.value)} disabled={busy}>
                    <option value="">Auto — let Gemini choose</option>
                    {SALE_BANNER_LAYOUT_KEYS.map(key => (
                      <option key={key} value={key}>
                        {LAYOUT_SHORT[key]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="adm-inline adm-sb-gen-actions">
                <button type="button" className="adm-btn dark" onClick={() => void generate()} disabled={!canGenerate}>
                  {generating ? (
                    <>
                      <span className="adm-spinner" aria-hidden="true" /> Generating…
                    </>
                  ) : (
                    <>
                      <Sparkle /> Generate Banner with Gemini
                    </>
                  )}
                </button>
                {generating ? (
                  <span className="adm-mini" role="status">
                    Writing copy and picking a ROUO palette — usually 5 to 20 seconds.
                  </span>
                ) : (
                  <span className="adm-mini">Nothing goes live until you save. Edit any field afterwards.</span>
                )}
              </div>

              {meta ? (
                <Notice kind={meta.source === "gemini" && !meta.degraded ? "ok" : "note"}>
                  {meta.note}
                  {meta.model ? ` Model: ${meta.model}.` : ""}
                </Notice>
              ) : null}

              <p className="adm-hint" style={{ margin: 0 }}>
                Without <code>GEMINI_API_KEY</code> (or if Gemini cannot be reached) the same button uses the built-in
                ROUO-palette template generator, and the note above says so.
              </p>
            </div>
          </Card>

          <Card title="Banner content" subtitle="Every field can be edited by hand before or after generating.">
            <div className="adm-form-grid">
              <Field label="Eyebrow" hint="Small uppercase line above the headline.">
                <input
                  className="adm-input"
                  value={draft.eyebrow}
                  maxLength={SALE_BANNER_LIMITS.eyebrow}
                  onChange={event => patch({ eyebrow: event.target.value })}
                  placeholder="THE SEASON'S EDIT"
                />
              </Field>
              <Field label="Discount text" hint="Shown large in the seal, e.g. UP TO 30% OFF.">
                <input
                  className="adm-input"
                  value={draft.discount}
                  maxLength={SALE_BANNER_LIMITS.discount}
                  onChange={event => patch({ discount: event.target.value })}
                  placeholder="UP TO 30% OFF"
                />
              </Field>
              <Field label="Headline" span>
                <input
                  className="adm-input"
                  value={draft.title}
                  maxLength={SALE_BANNER_LIMITS.title}
                  onChange={event => patch({ title: event.target.value })}
                  placeholder="A little something lovely"
                />
              </Field>
              <Field label="Description" span hint={`${draft.description.length} of ${SALE_BANNER_LIMITS.description} characters`}>
                <textarea
                  className="adm-textarea"
                  rows={3}
                  value={draft.description}
                  maxLength={SALE_BANNER_LIMITS.description}
                  onChange={event => patch({ description: event.target.value })}
                />
              </Field>
              <Field label="Button label">
                <input
                  className="adm-input"
                  value={draft.ctaLabel}
                  maxLength={SALE_BANNER_LIMITS.ctaLabel}
                  onChange={event => patch({ ctaLabel: event.target.value })}
                  placeholder="Shop the sale"
                />
              </Field>
              <Field label="Button link" hint="An in-page path such as /shop?sale=true, or a full https:// link.">
                <input
                  className="adm-input"
                  value={draft.ctaHref}
                  maxLength={SALE_BANNER_LIMITS.ctaHref}
                  onChange={event => patch({ ctaHref: event.target.value })}
                  placeholder="/shop?sale=true"
                />
              </Field>
              <Field label="Coupon code" hint="Optional. Shown as a “Code” chip; use a live code from Coupons.">
                <input
                  className="adm-input"
                  value={draft.couponCode}
                  maxLength={SALE_BANNER_LIMITS.couponCode}
                  onChange={event => patch({ couponCode: event.target.value.toUpperCase() })}
                  placeholder="CHRISTMAS2026"
                />
              </Field>
              <Field label="Palette theme" hint="Each theme uses only ROUO palette colours.">
                <select
                  className="adm-select"
                  value={draft.theme}
                  onChange={event => patch({ theme: event.target.value as SaleBannerTheme })}
                >
                  {SALE_BANNER_THEME_KEYS.map(key => (
                    <option key={key} value={key}>
                      {SALE_BANNER_THEMES[key].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Layout" span>
                <select
                  className="adm-select"
                  value={draft.layout}
                  onChange={event => patch({ layout: event.target.value as SaleBannerLayout })}
                >
                  {SALE_BANNER_LAYOUT_KEYS.map(key => (
                    <option key={key} value={key}>
                      {SALE_BANNER_LAYOUTS[key]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="adm-sb-palette" aria-hidden="true">
              {(
                [
                  ["Background", tokens.background],
                  ["Text", tokens.foreground],
                  ["Accent", tokens.accent],
                  ["Muted", tokens.muted],
                ] as [string, string][]
              ).map(([name, hex]) => (
                <span key={name} className="adm-sb-palette-chip">
                  <i style={{ background: hex }} />
                  {name} <code>{hex}</code>
                </span>
              ))}
            </div>
          </Card>
        </div>

        <Card
          title="Live preview"
          subtitle={`${tokens.label} · ${LAYOUT_SHORT[draft.layout]} — exactly as it renders below the homepage hero`}
          className="adm-sb-preview-card"
        >
          <div
            className={`adm-sb-preview${generating ? " is-generating" : ""}${draft.active ? "" : " is-hidden"}`}
            aria-busy={generating}
            aria-label="Sale banner preview"
          >
            <SaleBannerStrip banner={preview} />
          </div>
          <p className="adm-sb-preview-note">
            {draft.active
              ? "This strip sits directly below the hero on the homepage once saved."
              : "Preview only — the toggle is off, so nothing renders on the homepage until you publish."}
          </p>
        </Card>
      </div>
    </div>
  );
}
