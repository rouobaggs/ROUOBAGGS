// Shared sale-banner model for the storefront and admin panel (safe to import
// in both server and client code). The banner sits directly below the homepage
// hero and only renders when `active` is true.
//
// Copy can be written by hand, generated with Gemini from the admin panel
// (POST /api/admin/sale-banner) or produced by the deterministic template
// generator below when the AI stylist is not configured. Every option uses the
// core ROUO palette so generated styling never drifts off-brand.

export type SaleBannerTheme = "espresso" | "blush" | "rose" | "cream";
export type SaleBannerLayout = "editorial" | "split" | "ticker";
export type SaleBannerSource = "manual" | "gemini" | "template";

export type SaleBanner = {
  active: boolean;
  eyebrow: string;
  title: string;
  discount: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  couponCode: string;
  theme: SaleBannerTheme;
  layout: SaleBannerLayout;
  source: SaleBannerSource;
  generatedAt: string;
};

export type SaleBannerThemeTokens = {
  label: string;
  background: string;
  foreground: string;
  accent: string;
  accentForeground: string;
  muted: string;
  line: string;
};

// Only ROUO palette values (globals.css :root) plus the footer link tone.
// `accentForeground` is the text colour used on top of the accent colour, and
// `accent` doubles as the ribbon / seal colour on the storefront.
export const SALE_BANNER_THEMES: Record<SaleBannerTheme, SaleBannerThemeTokens> = {
  espresso: { label: "Espresso & Cream", background: "#251d1a", foreground: "#fffdfb", accent: "#f7e8df", accentForeground: "#251d1a", muted: "#cbbcb2", line: "rgba(255, 253, 251, 0.2)" },
  blush: { label: "Blush & Rose", background: "#f7e8df", foreground: "#251d1a", accent: "#b97767", accentForeground: "#fffdfb", muted: "#786b64", line: "#dfd0c7" },
  rose: { label: "Rose Clay", background: "#b97767", foreground: "#fffdfb", accent: "#251d1a", accentForeground: "#fffdfb", muted: "#fbf4ef", line: "rgba(255, 253, 251, 0.3)" },
  cream: { label: "Ivory & Peach", background: "#fffdfb", foreground: "#251d1a", accent: "#b97767", accentForeground: "#fffdfb", muted: "#786b64", line: "#dfd0c7" },
};

/** Inline CSS custom properties consumed by .sale-banner on the storefront and in the admin preview. */
export const saleThemeVars = (theme: SaleBannerTheme): Record<string, string> => {
  const tokens = SALE_BANNER_THEMES[theme] || SALE_BANNER_THEMES.espresso;
  return {
    "--sb-bg": tokens.background,
    "--sb-fg": tokens.foreground,
    "--sb-accent": tokens.accent,
    "--sb-accent-fg": tokens.accentForeground,
    "--sb-muted": tokens.muted,
    "--sb-line": tokens.line,
  };
};

export const SALE_BANNER_THEME_KEYS = Object.keys(SALE_BANNER_THEMES) as SaleBannerTheme[];

export const SALE_BANNER_LAYOUTS: Record<SaleBannerLayout, string> = {
  editorial: "Editorial — serif headline, discount seal and CTA in one wide frame",
  split: "Split — discount colour block beside the headline",
  ticker: "Ticker — repeating discount ribbon above the headline",
};

export const SALE_BANNER_LAYOUT_KEYS = Object.keys(SALE_BANNER_LAYOUTS) as SaleBannerLayout[];

export const SALE_BANNER_LIMITS = {
  eyebrow: 48,
  title: 64,
  discount: 44,
  description: 200,
  ctaLabel: 32,
  ctaHref: 300,
  couponCode: 24,
} as const;

export const DEFAULT_SALE_BANNER: SaleBanner = {
  active: false,
  eyebrow: "THE SEASON'S EDIT",
  title: "A little something lovely",
  discount: "UP TO 30% OFF",
  description: "Considered shapes and warm neutrals — now at their kindest prices, for a limited time.",
  ctaLabel: "Shop the sale",
  ctaHref: "/shop?sale=true",
  couponCode: "",
  theme: "espresso",
  layout: "editorial",
  source: "manual",
  generatedAt: "",
};

export const SALE_BANNER_SOURCE_LABELS: Record<SaleBannerSource, string> = {
  manual: "Written by hand",
  gemini: "Generated with Gemini",
  template: "Template generator (offline)",
};

const clampText = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function safeSaleHref(value: unknown, fallback = "/shop?sale=true"): string {
  const href = typeof value === "string" ? value.trim().slice(0, SALE_BANNER_LIMITS.ctaHref) : "";
  if (!href) return fallback;
  // In-page paths, http(s) links or mailto only — never javascript: / data: URLs.
  if (/^\/(?!\/)/.test(href) || /^https?:\/\//i.test(href) || /^mailto:[^@\s]+@[^@\s]+$/i.test(href)) return href;
  return fallback;
}

export const saleTheme = (value: unknown): SaleBannerTheme =>
  SALE_BANNER_THEME_KEYS.includes(value as SaleBannerTheme) ? (value as SaleBannerTheme) : DEFAULT_SALE_BANNER.theme;

export const saleLayout = (value: unknown): SaleBannerLayout =>
  SALE_BANNER_LAYOUT_KEYS.includes(value as SaleBannerLayout) ? (value as SaleBannerLayout) : DEFAULT_SALE_BANNER.layout;

export const saleSource = (value: unknown): SaleBannerSource =>
  value === "gemini" || value === "template" ? value : "manual";

/** Full normalisation for stored settings (fills blanks from defaults). */
export function normalizeSaleBanner(input: Partial<SaleBanner> | null | undefined): SaleBanner {
  const raw = (input || {}) as Partial<SaleBanner>;
  return {
    active: Boolean(raw.active),
    eyebrow: clampText(raw.eyebrow, SALE_BANNER_LIMITS.eyebrow) || DEFAULT_SALE_BANNER.eyebrow,
    title: clampText(raw.title, SALE_BANNER_LIMITS.title) || DEFAULT_SALE_BANNER.title,
    discount: clampText(raw.discount, SALE_BANNER_LIMITS.discount) || DEFAULT_SALE_BANNER.discount,
    description: clampText(raw.description, SALE_BANNER_LIMITS.description) || DEFAULT_SALE_BANNER.description,
    ctaLabel: clampText(raw.ctaLabel, SALE_BANNER_LIMITS.ctaLabel) || DEFAULT_SALE_BANNER.ctaLabel,
    ctaHref: safeSaleHref(raw.ctaHref, DEFAULT_SALE_BANNER.ctaHref),
    couponCode: clampText(raw.couponCode, SALE_BANNER_LIMITS.couponCode).toUpperCase(),
    theme: saleTheme(raw.theme),
    layout: saleLayout(raw.layout),
    source: saleSource(raw.source),
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt.slice(0, 40) : "",
  };
}

export type SaleBannerBrief = {
  brief?: string;
  title?: string;
  discount?: string;
  description?: string;
  ctaLabel?: string;
  ctaHref?: string;
  couponCode?: string;
  theme?: string;
  layout?: string;
};

// ---------------------------------------------------------------------------
// Deterministic template generator (used when Gemini is not configured or
// fails). Same brief always produces the same banner; every choice comes from
// the ROUO palette above.
// ---------------------------------------------------------------------------

function hashText(text: string): number {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

const TITLE_IDEAS = [
  "The Festive Edit",
  "The Considered Sale",
  "The Season's Edit",
  "The Everyday Edit",
  "The Private Sale",
  "The Quiet Luxury Sale",
];

const EYEBROW_IDEAS = ["LIMITED TIME", "THE SEASON'S EDIT", "A ROUO OFFER", "FOR A LITTLE WHILE", "THE SALE EDIT"];

const DESCRIPTION_IDEAS: Record<SaleBannerTheme, string[]> = {
  espresso: [
    "Considered shapes and warm neutrals — now at their kindest prices, for a limited time.",
    "Our most-loved silhouettes, quietly reduced. Yours while the edit lasts.",
    "Hand-finished details and everyday ease, thoughtfully priced for the season.",
  ],
  blush: [
    "Soft shapes, warm tones and gentle prices — a little lovelier while the edit lasts.",
    "Thoughtfully crafted bags for every beautiful chapter, now at their kindest prices.",
    "A considered selection of our favourites, reduced for a short while only.",
  ],
  rose: [
    "A warm, romantic edit of our most-loved pieces — reduced for a little while only.",
    "Soft silhouettes and rose-toned details, now at their kindest prices.",
    "Made for slow evenings and long memories. Yours at a gentler price this week.",
  ],
  cream: [
    "Clean ivory tones and refined shapes — our quiet luxury edit, now gently reduced.",
    "A pared-back edit of everyday pieces, reduced while the offer lasts.",
    "Modern silhouettes with nothing to prove, at their kindest prices this season.",
  ],
};

const CTA_IDEAS = ["Shop the sale", "Explore the edit", "Shop the edit", "Discover the sale"];

export function templateSaleBanner(input: SaleBannerBrief, today: Date = new Date()): SaleBanner {
  const brief = clampText(input.brief, 400);
  const seed = hashText(`${brief}|${clampText(input.title, 80)}|${clampText(input.discount, 60)}`);
  const lower = brief.toLowerCase();

  // Theme: an explicit admin choice wins, then a mood word in the brief, then
  // the deterministic rotation.
  const requestedTheme = brandTokens(lower).find(name => SALE_BANNER_THEME_KEYS.includes(name));
  const theme: SaleBannerTheme = input.theme
    ? saleTheme(input.theme)
    : requestedTheme || SALE_BANNER_THEME_KEYS[seed % SALE_BANNER_THEME_KEYS.length];

  // Layout: the same idea — explicit choice, keyword in the brief, rotation.
  const requestedLayout = (/ticker|ribbon|marquee|strip/.test(lower) ? "ticker" : /split|block|side/.test(lower) ? "split" : /editorial|classic|wide|seal/.test(lower) ? "editorial" : "") as SaleBannerLayout | "";
  const layout: SaleBannerLayout = input.layout ? saleLayout(input.layout) : requestedLayout || SALE_BANNER_LAYOUT_KEYS[(seed >> 3) % SALE_BANNER_LAYOUT_KEYS.length];

  // Discount: keep an admin value, or read one from the brief ("flat 20% off", "₹500 off").
  const percent = /(\d{1,2})\s*%\s*(off)?/.exec(brief);
  const flat = /(?:₹|rs\.?|inr)\s*([\d,]+)\s*off/i.exec(brief);
  const discount =
    clampText(input.discount, SALE_BANNER_LIMITS.discount) ||
    (flat
      ? `FLAT ₹${flat[1].replace(/,/g, "")} OFF`
      : percent
        ? `${/flat|sitewide|everything|all styles|storewide/i.test(brief) ? "" : "UP TO "}${percent[1]}% OFF`
        : "UP TO 30% OFF");

  const title = clampText(input.title, SALE_BANNER_LIMITS.title) || TITLE_IDEAS[seed % TITLE_IDEAS.length];
  const eyebrow = EYEBROW_IDEAS[(seed >> 2) % EYEBROW_IDEAS.length];
  const ideas = DESCRIPTION_IDEAS[theme];
  const description = clampText(input.description, SALE_BANNER_LIMITS.description) || ideas[(seed >> 5) % ideas.length];

  return {
    active: false,
    eyebrow,
    title,
    discount,
    description,
    ctaLabel: clampText(input.ctaLabel, SALE_BANNER_LIMITS.ctaLabel) || (layout === "ticker" ? "Shop the sale" : CTA_IDEAS[seed % CTA_IDEAS.length]),
    ctaHref: safeSaleHref(input.ctaHref, "/shop?sale=true"),
    couponCode: clampText(input.couponCode, SALE_BANNER_LIMITS.couponCode).toUpperCase(),
    theme,
    layout,
    source: "template",
    generatedAt: today.toISOString(),
  };
}

function brandTokens(lower: string): SaleBannerTheme[] {
  const tokens: SaleBannerTheme[] = [];
  if (/espresso|dark|noir|black|midnight|contrast|ink/.test(lower)) tokens.push("espresso");
  if (/blush|peach|soft|romantic|gentle|pastel/.test(lower)) tokens.push("blush");
  if (/rose|clay|terracotta|warm|festive|wedding/.test(lower)) tokens.push("rose");
  if (/cream|ivory|minimal|clean|quiet|luxury|light/.test(lower)) tokens.push("cream");
  return tokens;
}

// ---------------------------------------------------------------------------
// Gemini prompt + answer parsing (server-only callers)
// ---------------------------------------------------------------------------

export function saleBannerSystemPrompt(couponCodes: string[]): string {
  const themes = SALE_BANNER_THEME_KEYS.map(key => {
    const tokens = SALE_BANNER_THEMES[key];
    return `- "${key}" (${tokens.label}): background ${tokens.background}, text ${tokens.foreground}, accent ${tokens.accent}, muted ${tokens.muted}, hairline ${tokens.line}`;
  }).join("\n");
  const layouts = SALE_BANNER_LAYOUT_KEYS.map(key => `- "${key}": ${SALE_BANNER_LAYOUTS[key]}`).join("\n");
  return `You are the ROUO brand copywriter. ROUO is an Indian handbag label: warm, refined, editorial, never pushy or shouty. Prices are in Indian rupees (INR).

Write ONE homepage sale banner for the strip directly below the hero. The banner only uses these ROUO palette themes (exact hex values, do not invent colours):
${themes}

Available layouts:
${layouts}

RULES:
1. Return JSON only, exactly: {"eyebrow": string, "title": string, "discount": string, "description": string, "ctaLabel": string, "couponCode": string, "theme": string, "layout": string}
2. eyebrow: max 6 words, uppercase, no emoji, no exclamation marks.
3. title: max 7 words, sentence case, elegant serif headline (e.g. "The Festive Edit", "Softly reduced, beautifully made").
4. discount: short and concrete, max 5 words, uppercase, e.g. "UP TO 30% OFF" or "FLAT ₹500 OFF". Never invent a discount larger than the brief allows; if the brief gives none, keep it to "UP TO 30% OFF".
5. description: one or two calm sentences, 18 to 30 words, no emoji, no markdown, no exclamation marks. Mention an occasion or feeling, not hype.
6. ctaLabel: 2 to 4 words, e.g. "Shop the sale", "Explore the edit".
7. couponCode: only one of these live codes if it genuinely fits, otherwise "" — never invent a code. Live codes: ${couponCodes.length ? couponCodes.join(", ") : "none"}.
8. theme: one of "espresso", "blush", "rose", "cream". Match the mood: festive/wedding -> "rose" or "espresso"; soft/romantic -> "blush"; quiet luxury/clean -> "cream"; bold contrast -> "espresso".
9. layout: one of "editorial", "split", "ticker".
10. Do not use em dashes more than once; never promise delivery dates or policies.`;
}

export type SaleBannerDraft = Pick<SaleBanner, "eyebrow" | "title" | "discount" | "description" | "ctaLabel" | "ctaHref" | "couponCode" | "theme" | "layout" | "source" | "generatedAt">;

/** Turn Gemini's JSON into a safe draft, falling back to the template per field. */
// Models occasionally wrap the JSON in a fence or add a sentence before or
// after it; this pulls out the outermost object and tolerates those extras.
function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^\uFEFF/, "").replace(/[\u200b-\u200d\u2060]/g, "").trim();
  const unfenced = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const candidate = unfenced.startsWith("{") ? unfenced : unfenced.slice(Math.max(0, unfenced.indexOf("{")), unfenced.lastIndexOf("}") + 1);
  if (!candidate) return null;
  try {
    const value = JSON.parse(candidate);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Keys are compared without case or punctuation ("cta_label", "CTA label" and
// "ctaLabel" all land on the same field), and a nested {"banner": {...}} reply
// is unwrapped.
function fieldMap(parsed: Record<string, unknown>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  const add = (source: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(source)) map.set(key.toLowerCase().replace(/[^a-z]/g, ""), value);
  };
  add(parsed);
  const nested = parsed.banner;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) add(nested as Record<string, unknown>);
  return map;
}

export function parseSaleBannerAnswer(text: string, input: SaleBannerBrief, liveCoupons: string[], fallback: SaleBanner, today: Date = new Date()): SaleBannerDraft {
  const parsed = extractJsonObject(text);
  if (!parsed) {
    return { ...fallback, ctaHref: safeSaleHref(input.ctaHref, fallback.ctaHref), generatedAt: today.toISOString() };
  }

  const fields = fieldMap(parsed);
  const field = (key: string) => clampText(fields.get(key), 4000);
  const option = (key: string) => field(key).toLowerCase().replace(/[^a-z]/g, "");

  const allowedCoupons = liveCoupons.map(code => code.toUpperCase());
  const rawCoupon = field("couponCode").replace(/^["'`]+|["'`]+$/g, "").toUpperCase();
  const couponCode = rawCoupon && allowedCoupons.includes(rawCoupon) ? rawCoupon : clampText(input.couponCode, SALE_BANNER_LIMITS.couponCode).toUpperCase();

  const theme = saleTheme(option("theme"));
  const layout = saleLayout(option("layout"));

  return {
    eyebrow: clampText(field("eyebrow"), SALE_BANNER_LIMITS.eyebrow) || fallback.eyebrow,
    title: clampText(field("title"), SALE_BANNER_LIMITS.title) || fallback.title,
    discount: clampText(field("discount"), SALE_BANNER_LIMITS.discount) || fallback.discount,
    description: clampText(field("description"), SALE_BANNER_LIMITS.description) || fallback.description,
    ctaLabel: clampText(field("ctaLabel"), SALE_BANNER_LIMITS.ctaLabel) || fallback.ctaLabel,
    ctaHref: safeSaleHref(input.ctaHref, fallback.ctaHref),
    couponCode,
    theme: SALE_BANNER_THEME_KEYS.includes(theme) ? theme : fallback.theme,
    layout: SALE_BANNER_LAYOUT_KEYS.includes(layout) ? layout : fallback.layout,
    source: "gemini",
    generatedAt: today.toISOString(),
  };
}
