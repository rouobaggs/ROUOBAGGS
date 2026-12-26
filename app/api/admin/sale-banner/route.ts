import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { couponEligibility, logActivity, readCoupons } from "@/lib/admin/store";
import { defaultChatModel, geminiConfigured, generateContent } from "@/lib/gemini";
import {
  parseSaleBannerAnswer,
  saleBannerSystemPrompt,
  templateSaleBanner,
  type SaleBannerBrief,
} from "@/lib/sale-banner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Admin-only copywriter for the homepage sale banner. Sends the admin's brief to
// Gemini (when GEMINI_API_KEY is configured) and falls back to the deterministic
// ROUO-palette template generator otherwise. Nothing is saved here: the admin
// previews the draft and publishes it through PATCH /api/admin/content.

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function POST(request: Request) {
  const admin = await requirePermission("content");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid banner brief" }, { status: 400 });

  const brief: SaleBannerBrief = {
    brief: text(body.brief, 400),
    title: text(body.title, 80),
    discount: text(body.discount, 60),
    description: text(body.description, 300),
    ctaLabel: text(body.ctaLabel, 40),
    ctaHref: text(body.ctaHref, 300),
    couponCode: text(body.couponCode, 24),
    theme: text(body.theme, 20),
    layout: text(body.layout, 20),
  };
  if (!brief.brief && !brief.title && !brief.discount) {
    return NextResponse.json({ error: "Describe the offer or campaign first so the generator has something to work with." }, { status: 400 });
  }

  // Only live coupons are offered to the model, so it can never surface an
  // expired or invented code on the storefront.
  const liveCoupons = (await readCoupons())
    .filter(coupon => !couponEligibility(coupon, 1_000_000_000).error)
    .map(coupon => coupon.code.toUpperCase());

  const fallback = templateSaleBanner(brief);
  const templateOnly = (configured: boolean, note: string, degraded = false) =>
    NextResponse.json({ banner: fallback, source: "template", configured, ...(degraded ? { degraded: true } : {}), note });

  if (!geminiConfigured()) {
    return templateOnly(false, "GEMINI_API_KEY is not configured on this server, so the on-brand ROUO template generator filled the banner. Edit any field before publishing.");
  }

  const prompt = [
    "Write the ROUO homepage sale banner for the brief below.",
    `Admin brief: ${brief.brief || "(no extra brief — keep it timeless and seasonal)"}`,
    brief.discount ? `Discount text to respect: ${brief.discount}` : "",
    brief.title ? `Working headline (improve only if you can keep its meaning): ${brief.title}` : "",
    brief.description ? `Working description (you may refine it): ${brief.description}` : "",
    brief.theme ? `Use palette theme "${brief.theme}".` : "Choose the palette theme that best matches the mood of the brief.",
    brief.layout ? `Use layout "${brief.layout}".` : "Choose the layout that best presents this offer.",
    `The call-to-action links to: ${brief.ctaHref || "/shop?sale=true"}.`,
    "Return JSON only.",
  ]
    .filter(Boolean)
    .join("\n");

  // The chat model is a thinking model, and its private reasoning counts
  // against maxOutputTokens (at the default budget a 600-token reply was cut
  // off mid-object after ~480 reasoning tokens). A short JSON copywriting task
  // does not need that reasoning, so thinking is switched off here and the
  // whole budget goes to the answer. If a reply still comes back truncated or
  // unparseable, one tighter retry asks for a single compact JSON line.
  const retryNote = "IMPORTANT: your previous reply was not a complete JSON object. Reply with ONE compact JSON object on a single line containing exactly the eight keys, no markdown and no commentary.";
  let truncated = false;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await generateContent({
      system: saleBannerSystemPrompt(liveCoupons),
      parts: [{ text: attempt === 1 ? prompt : `${prompt}\n\n${retryNote}` }],
      json: true,
      temperature: attempt === 1 ? 0.85 : 0.55,
      maxOutputTokens: 1200,
      timeoutMs: 40_000,
      thinkingBudget: 0,
    });

    if ("error" in result) {
      console.error("Sale banner generation fallback:", result.code, result.status);
      const reason =
        result.code === "missing_key"
          ? "GEMINI_API_KEY is missing on the server"
          : result.code === "rate_limited"
            ? "Gemini's rate limit was reached"
            : result.code === "billing"
              ? "Gemini quota is not available for this project"
              : result.code === "timeout"
                ? "Gemini took too long to answer"
                : "Gemini could not be reached";
      return templateOnly(true, `${reason}, so the on-brand ROUO template generator filled the banner instead. Edit any field before publishing.`, true);
    }

    truncated = Boolean(result.truncated);
    const draft = parseSaleBannerAnswer(result.text, brief, liveCoupons, fallback);
    if (draft.source === "gemini") {
      await logActivity(admin.email, "Generated sale banner copy", "gemini").catch(() => undefined);
      return NextResponse.json({
        banner: draft,
        source: "gemini",
        configured: true,
        model: defaultChatModel(),
        note: "Copy and styling generated with Gemini in the ROUO palette. Review the preview, then publish.",
      });
    }
    // Parse miss: loop once more unless the reply was already a second try.
  }

  await logActivity(admin.email, "Generated sale banner copy", "template").catch(() => undefined);
  return NextResponse.json({
    banner: fallback,
    source: "template",
    configured: true,
    note: truncated
      ? "Gemini's reply was cut off before the banner was complete, so the ROUO template generator filled the banner. Try again, or edit any field before publishing."
      : "Gemini replied in an unexpected format, so the ROUO template generator filled the banner. Edit any field before publishing.",
  });
}
