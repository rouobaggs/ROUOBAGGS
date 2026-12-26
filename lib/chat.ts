import type { Product } from "@/lib/catalog";
import type { GeminiPart } from "@/lib/gemini";

// Catalog-aware helpers for the ROUO shopping assistant. The model only ever
// sees the live catalogue as a numbered list and can only point back at ids
// from that list, so every card the customer sees is a real in-store product.

export type ChatProduct = {
  id: number;
  name: string;
  slug: string;
  price: number;
  mrp: number;
  category: string;
  collection: string;
  colors: string[];
  material: string;
  inStock: boolean;
  image: string;
  href: string;
};

export type ChatReply = {
  reply: string;
  products: ChatProduct[];
  configured: boolean;
  mode: "gemini" | "offline";
  degraded?: boolean;
};

export const toChatProduct = (product: Product): ChatProduct => {
  const stock = (product.variants?.length ? product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock || 0), 0) : product.stock) || 0;
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: product.price,
    mrp: product.mrp,
    category: product.category,
    collection: product.collection,
    colors: product.colors || [],
    material: product.material || "",
    inStock: stock > 0 && product.available !== false,
    image: product.image || "",
    href: `/product/${encodeURIComponent(product.slug)}`,
  };
};

export const catalogSize = (products: Product[]) => products.length;

/** Compact, unambiguous catalogue block. One line per product keeps prompts small and grounded. */
export function catalogForPrompt(products: Product[]): string {
  return products
    .map(product => {
      const stock = product.variants?.length ? product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock || 0), 0) : product.stock;
      const state = stock > 0 && product.available !== false ? `in stock (${stock})` : "SOLD OUT";
      const description = (product.description || "").replace(/\s+/g, " ").trim().slice(0, 150);
      const collections = product.collections?.length ? product.collections.join(", ") : product.collection;
      return `[${product.id}] ${product.name} | ${product.category} | ${collections} | ₹${product.price}${product.mrp > product.price ? ` (MRP ₹${product.mrp})` : ""} | Colours: ${product.colors?.join(", ") || "—"} | ${product.material || "—"} | ${state}${description ? ` | ${description}` : ""}`;
    })
    .join("\n");
}

export const assistantSystemPrompt = (products: Product[]) => `You are "Rouo Assistant", the in-store shopping assistant for ROUO, an Indian handbag brand. All prices are in Indian rupees (INR).

RULES — follow every one:
1. Recommend ONLY products that appear in the CATALOG below. Never invent a product, price, discount, colour, stock level, URL or image. Use the exact names and prices from the catalogue.
2. List the ids of every product you mention in "productIds", in the order you recommend them (0 to 4 ids). If nothing in the catalogue fits, return an empty list and say so plainly.
3. Only recommend items marked "in stock". If the customer asks for something marked "SOLD OUT", say it is sold out and offer an in-stock alternative from the catalogue.
4. Do not promise delivery dates, coupon codes, extra discounts or policies beyond this: shipping is free on orders above ₹2,500 and ₹99 otherwise; returns are accepted within 7 days on unused pieces.
5. When the customer shares a photo, first identify the outfit's dominant colours, occasion, formality and style from the image, then pick 2 to 4 bags that genuinely pair with it. Briefly explain why each choice works (colour harmony and silhouette/occasion fit).
6. Keep the reply warm, specific and concise: 2 to 5 short sentences of styling advice in "reply". No markdown headings. Reply in the same language the customer used.
7. Politely decline requests unrelated to ROUO shopping in one sentence, then steer back to bags.
8. Answer with JSON only, exactly in this shape: {"reply": "<message>", "productIds": [<ids>]}

CATALOG (${products.length} products):
${catalogForPrompt(products)}`;

/** Build the Gemini user parts. An optional data URL image is turned into inline image data. */
export function buildUserParts(message: string, image?: { mimeType: string; base64: string }): GeminiPart[] {
  const text = message.trim();
  if (!image) return [{ text: text || "Suggest a bag from the ROUO collection." }];
  const caption = text
    ? `The customer wrote: "${text}". They also shared the attached photo. Analyse the outfit's dominant colours, occasion, formality and style, then recommend 2 to 4 matching ROUO bags from the catalogue and explain briefly why they pair well.`
    : "The customer shared this photo of a look they want to match. Analyse its dominant colours, occasion, formality and style, then recommend 2 to 4 matching ROUO bags from the catalogue and explain briefly why they pair well.";
  return [{ text: caption }, { inlineData: { mimeType: image.mimeType, data: image.base64 } }];
}

export type ParsedAnswer = { reply: string; productIds: number[] };

function toIdList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.flatMap(entry => {
    if (typeof entry === "number" || typeof entry === "string") return [Number(entry)];
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      return [Number(record.id ?? record.productId ?? record.product_id)];
    }
    return [];
  });
  return [...new Set(ids.filter(id => Number.isInteger(id) && id > 0))].slice(0, 4);
}

/** Parse the model's JSON answer, tolerating code fences, alternate keys or a reply cut off by the token limit. */
export function parseAssistantAnswer(text: string): ParsedAnswer {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const start = cleaned.indexOf("{");
  const candidate = start >= 0 ? cleaned.slice(start, cleaned.lastIndexOf("}") + 1) : "";
  let reply = "";
  let ids: number[] = [];

  if (candidate) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const replyValue = parsed.reply ?? parsed.message ?? parsed.answer ?? parsed.text;
      if (typeof replyValue === "string") reply = replyValue.trim();
      ids = toIdList(parsed.productIds ?? parsed.product_ids ?? parsed.ids ?? parsed.products ?? parsed.recommended ?? parsed.matches);
    } catch {
      /* fall through to tolerant extraction below */
    }
  }

  // Truncated JSON: pull a complete "reply" string even when the closing brace never arrived.
  if (!reply) {
    const matched = cleaned.match(/"(?:reply|message|answer|text)"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (matched) {
      try {
        reply = String(JSON.parse(`"${matched[1]}"`)).trim();
      } catch {
        reply = matched[1].replace(/\\n/g, " ").replace(/\\"/g, '"').trim();
      }
    }
  }

  // Truncated id list or an id block after malformed text.
  if (!ids.length) {
    const block = cleaned.match(/"(?:productIds|product_ids|ids|products|recommended|matches)"\s*:\s*\[([^\]]*)/);
    if (block) {
      ids = toIdList(block[1].split(",").map(part => (part.match(/\d+/) || [""])[0]).filter(Boolean));
    }
  }

  // Plain-text answer (or JSON cut off inside the reply string): keep whatever is readable.
  if (!reply) {
    const partial = cleaned.match(/^\{\s*"(?:reply|message|answer|text)"\s*:\s*"([\s\S]*)$/);
    if (partial) {
      const body = partial[1]
        .replace(/"\s*,\s*"(?:productIds|product_ids|ids|products|recommended|matches)"[\s\S]*$/, "")
        .replace(/"\s*,?\s*\}?\s*$/, "");
      try {
        reply = String(JSON.parse(`"${body}"`)).trim();
      } catch {
        reply = body.replace(/\\n/g, " ").replace(/\\"/g, '"').trim();
      }
    } else if (!cleaned.startsWith("{")) {
      reply = cleaned.trim();
    }
  }

  return { reply: reply.slice(0, 1800), productIds: ids };
}

export function productsByIds(products: Product[], ids: number[]): ChatProduct[] {
  const map = new Map(products.map(product => [product.id, product]));
  return ids.map(id => map.get(id)).filter((product): product is Product => Boolean(product)).map(toChatProduct);
}

const inStock = (product: Product) => {
  if (product.available === false) return false;
  const stock = product.variants?.length
    ? product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock || 0), 0)
    : product.stock;
  return stock > 0;
};

/**
 * Card ids used when the model answered in words but returned no usable ids (for
 * example a reply cut off by the token limit). Shoppers always see real product
 * cards beside a styling answer as long as something is in stock.
 */
export function fallbackProductIds(message: string, products: Product[], hadImage: boolean): number[] {
  const local = localFallback(message, products, hadImage).productIds;
  if (local.length) return local.slice(0, 4);
  return products
    .filter(inStock)
    .sort(
      (a, b) =>
        Number(Boolean(b.bestseller)) - Number(Boolean(a.bestseller)) ||
        (b.salesCount || 0) - (a.salesCount || 0) ||
        Number(Boolean(b.newArrival)) - Number(Boolean(a.newArrival)) ||
        b.price - a.price,
    )
    .slice(0, 3)
    .map(product => product.id);
}

// ---------------------------------------------------------------------------
// Offline assistant: used when GEMINI_API_KEY is not configured or Gemini is
// temporarily unavailable. It is an honest, rule-based matcher over the same
// live catalogue, so customers still get useful product cards.
// ---------------------------------------------------------------------------

function parseBudget(text: string): number | null {
  const patterns = [
    /(?:under|below|less than|upto|up to|within|max(?:imum)?|budget(?: of| is)?|around|about|<=?)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i,
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k)?\s*(?:or less|max(?:imum)?|budget|below|under|onwards|or below)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const base = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(base) && base > 0) return match[2] ? base * 1000 : base;
    }
  }
  return null;
}

const CATEGORY_HINTS: [RegExp, string][] = [
  [/tote/i, "Tote Bags"],
  [/sling|cross[- ]?body/i, "Sling Bags"],
  [/clutch|evening|party|wedding|cocktail|reception|sangeet|gown/i, "Clutches"],
  [/wallet|card ?holder/i, "Wallets"],
  [/shoulder/i, "Shoulder Bags"],
  [/handbag|mini bag|top handle/i, "Handbags"],
];

export function localFallback(message: string, products: Product[], hadImage: boolean): { reply: string; productIds: number[] } {
  const text = message.trim();
  const lower = text.toLowerCase();
  const budget = parseBudget(text);
  const wantedCategories = CATEGORY_HINTS.filter(([pattern]) => pattern.test(text)).map(([, category]) => category);
  const wantedColours = [...new Set(products.flatMap(product => product.colors || []))].filter(colour => new RegExp(`\\b${colour.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
  const wantsParty = /party|wedding|evening|cocktail|reception|sangeet|festive|dinner|date/i.test(text);
  const wantsWork = /office|work|everyday|daily|college|travel|commute|casual/i.test(text);

  const scored = products
    .map(product => {
      const stock = product.variants?.length ? product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock || 0), 0) : product.stock;
      if (stock <= 0 || product.available === false) return null;
      let score = 0;
      if (wantedCategories.length && wantedCategories.some(category => category.toLowerCase() === product.category.toLowerCase())) score += 4;
      if (wantedColours.some(colour => (product.colors || []).some(entry => entry.toLowerCase() === colour.toLowerCase()))) score += 2.5;
      if (wantsParty && /clutch/i.test(product.category)) score += 2;
      if (wantsParty && /premium/i.test((product.collections || [product.collection]).join(" "))) score += 1.5;
      if (wantsWork && /tote|sling|shoulder/i.test(product.category)) score += 2;
      if (budget !== null) {
        if (product.price > budget) return null;
        score += 1.5;
      }
      if (product.bestseller) score += 0.6;
      return { product, score };
    })
    .filter((entry): entry is { product: Product; score: number } => Boolean(entry))
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price);

  const hasSignal = Boolean(wantedCategories.length || wantedColours.length || budget !== null || wantsParty || wantsWork);
  const chosen = (hasSignal ? scored.filter(entry => entry.score > 0) : scored.sort((a, b) => a.product.price - b.product.price)).slice(0, 4).map(entry => entry.product);

  const intro = hadImage
    ? "Outfit photo matching needs Gemini to be connected on the server (GEMINI_API_KEY). Offline, I can only match by words — tell me the outfit's main colour and the occasion, and here are a few popular in-stock pieces meanwhile:"
    : "The AI stylist is offline right now (GEMINI_API_KEY is not configured), so this is a quick catalogue match rather than a full AI answer.";

  if (!chosen.length) {
    return {
      reply: `${intro} I could not find an in-stock piece matching that${budget !== null ? ` under ₹${budget.toLocaleString("en-IN")}` : ""}. Try a higher budget, another colour, or browse the full collection.`,
      productIds: [],
    };
  }

  const parts: string[] = [intro];
  if (budget !== null) parts.push(`Within ₹${budget.toLocaleString("en-IN")}:`);
  else if (wantedCategories.length) parts.push(`From ${[...new Set(wantedCategories)].join(" / ")}:`);
  else if (wantedColours.length) parts.push(`Pieces available in ${wantedColours.join(", ")}:`);
  else if (wantsParty) parts.push("Evening-ready picks:");
  else if (wantsWork) parts.push("Easy everyday picks:");
  return { reply: parts.join(" "), productIds: chosen.map(product => product.id) };
}
