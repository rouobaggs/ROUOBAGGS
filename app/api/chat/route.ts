import { NextResponse } from "next/server";
import { z } from "zod";
import { getCatalogue } from "@/lib/server-data";
import { visibleProducts } from "@/lib/filter-products";
import {
  assistantSystemPrompt,
  buildUserParts,
  fallbackProductIds,
  localFallback,
  parseAssistantAnswer,
  productsByIds,
} from "@/lib/chat";
import { defaultChatModel, geminiConfigured, generateContent, type GeminiPart } from "@/lib/gemini";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// In-store shopping assistant.
//
// Every product card the customer sees comes from the live catalogue on this
// server: the model receives a numbered list of products and may only point
// back at ids from that list. If GEMINI_API_KEY is missing (or Gemini is
// temporarily unavailable) the route still answers, using a small rule-based
// catalogue matcher, and says plainly that the AI stylist is offline.

const MAX_MESSAGE = 1200;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_HISTORY = 8;
const ACCEPTED_IMAGE = new Set(["image/jpeg", "image/png", "image/webp"]);

const bodySchema = z.object({
  message: z.string().max(MAX_MESSAGE).optional().default(""),
  image: z.string().max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64).optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(MAX_MESSAGE) }))
    .max(MAX_HISTORY * 2)
    .optional()
    .default([]),
});

type ParsedImage = { mimeType: string; base64: string; bytes: number };

function parseImageDataUrl(value: string | undefined): { image: ParsedImage } | { error: string } | null {
  if (!value) return null;
  const match = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value.trim());
  if (!match) return { error: "That photo could not be read. Choose a JPG, PNG or WebP image." };
  const mimeType = match[1].toLowerCase();
  if (!ACCEPTED_IMAGE.has(mimeType)) return { error: "Use a JPG, PNG or WebP photo so the assistant can read it." };
  const base64 = match[2].replace(/\s+/g, "");
  const bytes = Math.floor((base64.length * 3) / 4);
  if (bytes === 0) return { error: "That photo is empty. Choose another image." };
  if (bytes > MAX_IMAGE_BYTES) return { error: "That photo is larger than 5 MB. Choose a smaller image." };
  return { image: { mimeType, base64, bytes } };
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const limit = rateLimit(`chat:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "You're sending messages very quickly. Please wait a moment and try again.", retryAfter: limit.retryAfter },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "That message could not be read. Please try again." }, { status: 400 });
  }

  const message = parsed.data.message.trim();
  const parsedImage = parseImageDataUrl(parsed.data.image);
  if (parsedImage && "error" in parsedImage) {
    return NextResponse.json({ error: parsedImage.error }, { status: 400 });
  }
  const image = parsedImage?.image ?? null;

  if (!message && !image) {
    return NextResponse.json({ error: "Type a question or attach a photo of your outfit." }, { status: 400 });
  }

  const allProducts = await getCatalogue();
  // Only products visible on the storefront are visible to the assistant.
  const products = visibleProducts(allProducts);
  if (!products.length) {
    return NextResponse.json({
      reply: "The ROUO collection is being restocked right now. Please check back in a little while.",
      products: [],
      configured: geminiConfigured(),
      mode: "offline",
    });
  }

  const offline = (degraded: boolean, note?: string): NextResponse => {
    const fallback = localFallback(message, products, Boolean(image));
    const body = {
      reply: degraded && note ? `${note}\n\n${fallback.reply}` : fallback.reply,
      products: productsByIds(products, fallback.productIds),
      configured: geminiConfigured(),
      mode: "offline",
      ...(degraded ? { degraded: true } : {}),
    };
    return NextResponse.json(body);
  };

  // Graceful notice when no Gemini key is on the server.
  if (!geminiConfigured()) return offline(false);

  // A little recent conversation so follow-ups like "anything cheaper?" work.
  const history = parsed.data.history
    .filter(entry => entry.text.trim())
    .slice(-MAX_HISTORY)
    .map(entry => `${entry.role === "assistant" ? "Assistant" : "Customer"}: ${entry.text.trim()}`)
    .join("\n");

  const parts: GeminiPart[] = [
    ...(history ? [{ text: `Recent conversation, for context only:\n${history}` }] : []),
    ...buildUserParts(message, image ? { mimeType: image.mimeType, base64: image.base64 } : undefined),
  ];

  const result = await generateContent({
    system: assistantSystemPrompt(products),
    parts,
    json: true,
    temperature: 0.55,
    // Generous budget so thinking tokens never starve the JSON answer (which
    // would otherwise drop the product ids and leave a text-only reply).
    maxOutputTokens: 2600,
    timeoutMs: 50_000,
  });

  if ("error" in result) {
    console.error("Chat fallback:", result.code, result.status);
    const note =
      result.code === "missing_key"
        ? "The AI stylist is not connected yet (GEMINI_API_KEY is missing on the server), so this is a quick catalogue match."
        : result.code === "billing"
          ? "The AI stylist is temporarily unavailable on this server, so this is a quick catalogue match."
          : result.code === "rate_limited"
            ? "The AI stylist is busy right now, so this is a quick catalogue match."
            : "The AI stylist could not be reached just now, so this is a quick catalogue match.";
    return offline(true, note);
  }

  const answer = parseAssistantAnswer(result.text);
  // Unknown ids are dropped: the model cannot surface a product that is not in
  // the live storefront catalogue. If the model returned no usable ids (or its
  // JSON was cut off), fall back to live in-stock matches so a styling reply
  // always arrives with clickable product cards.
  let cards = productsByIds(products, answer.productIds);
  let reply = answer.reply;
  if (!cards.length) {
    cards = productsByIds(products, fallbackProductIds(message, products, Boolean(image)));
    if (!reply) reply = "Here are a few in-stock pieces from the ROUO collection that pair beautifully.";
  }
  if (!reply) reply = "Here are a few pieces from the ROUO collection.";

  return NextResponse.json({
    reply,
    products: cards,
    configured: true,
    mode: "gemini",
    model: defaultChatModel(),
    ...(result.truncated ? { truncated: true } : {}),
  });
}
