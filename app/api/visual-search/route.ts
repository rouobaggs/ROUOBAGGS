import { NextResponse } from "next/server";
import { getCatalogue } from "@/lib/server-data";
import { cosineSimilarity, embedImage, embeddingConfigured } from "@/lib/embeddings";
import { freshEntries, indexProducts } from "@/lib/visual-index";
import { appendSearchLog, readSearchLogs, readSettings } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const started = Date.now();
  const settings = await readSettings();
  const config = settings.imageSearch;
  const maxBytes = Math.min(Math.max(Number(config.maxUploadMb) || 8, 1), 20) * 1024 * 1024;
  // The admin threshold is authoritative; the environment value is a fallback for
  // installs that have never opened the panel.
  const threshold = Math.min(
    Math.max(Number(config.threshold) || Number(process.env.VISUAL_MATCH_THRESHOLD) || 0.5, 0.2),
    0.95,
  );

  // Every attempt is recorded, including the ones rejected before Gemini is
  // called, so the admin analytics tell the truth about failures.
  const record = (ok: boolean, matches: number, topScore: number, code?: string) =>
    appendSearchLog({
      ok,
      matches,
      topScore: Number(topScore.toFixed(4)),
      durationMs: Date.now() - started,
      ...(code ? { code } : {}),
    }).catch(() => undefined);

  if (!config.enabled) {
    await record(false, 0, 0, "disabled");
    return NextResponse.json(
      { error: "Visual search is paused by the store team. Search by name instead.", code: "disabled" },
      { status: 503 },
    );
  }

  if (Number(config.dailyLimit) > 0) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const today = (await readSearchLogs()).filter(log => new Date(log.at).getTime() >= todayStart.getTime()).length;
    if (today >= Number(config.dailyLimit)) {
      await record(false, 0, 0, "limit");
      return NextResponse.json(
        { error: "Visual search has reached today's limit. Please try again tomorrow or search by name.", code: "limit" },
        { status: 429 },
      );
    }
  }

  if (!embeddingConfigured()) {
    await record(false, 0, 0, "missing_key");
    return NextResponse.json(
      {
        error: "Visual search is not configured yet. Add GEMINI_API_KEY to the server environment, then rebuild the visual index.",
        code: "missing_key",
      },
      { status: 503 },
    );
  }

  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes + 64 * 1024) {
    await record(false, 0, 0, "too_large");
    return NextResponse.json(
      { error: `That photo is larger than ${Math.round(maxBytes / (1024 * 1024))} MB. Choose a smaller image.` },
      { status: 413 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    await record(false, 0, 0, "invalid_upload");
    return NextResponse.json({ error: "The upload could not be read. Choose a JPG or PNG photo." }, { status: 400 });
  }

  const file = form.get("image");
  if (!(file instanceof File)) {
    await record(false, 0, 0, "no_file");
    return NextResponse.json({ error: "Choose a photo to search with." }, { status: 400 });
  }
  if (file.size === 0) {
    await record(false, 0, 0, "empty_file");
    return NextResponse.json({ error: "That file is empty. Choose another photo." }, { status: 400 });
  }
  if (file.size > maxBytes) {
    await record(false, 0, 0, "too_large");
    return NextResponse.json(
      { error: `That photo is larger than ${Math.round(maxBytes / (1024 * 1024))} MB. Choose a smaller image.` },
      { status: 413 },
    );
  }
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    await record(false, 0, 0, "format");
    return NextResponse.json(
      { error: "Use a JPG or PNG photo. Other formats are converted in the browser before upload." },
      { status: 415 },
    );
  }

  const products = await getCatalogue();
  // New products are embedded on demand; unchanged photos are reused from the
  // index. This first search can therefore take a few seconds to warm up.
  const indexing = await indexProducts(products, { max: 12, concurrency: 3 });
  if (indexing.indexed === 0) {
    const first = indexing.failed[0]?.error;
    const code = indexing.fatal === "billing" ? "billing" : indexing.fatal === "auth" ? "auth" : "index_unavailable";
    await record(false, 0, 0, code);
    return NextResponse.json(
      {
        error: first
          ? `The product index could not be built. ${first}`
          : "The product index could not be built. Check that the product photos are reachable.",
        code,
        fatal: indexing.fatal,
        failed: indexing.failed.slice(0, 3).map(item => ({ name: item.name, error: item.error })),
      },
      { status: indexing.fatal === "billing" ? 402 : 503 },
    );
  }

  const query = await embedImage({
    base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
    mimeType: file.type,
  });

  if ("error" in query) {
    await record(false, 0, 0, query.code);
    return NextResponse.json({ error: query.error, code: query.code }, { status: query.status });
  }

  const entries = await freshEntries(products);
  const ranked = entries
    .map(({ product, vector }) => ({ product, score: cosineSimilarity(query.vector, vector) }))
    .sort((a, b) => b.score - a.score);

  const matches = ranked
    .filter(item => item.score >= threshold)
    .slice(0, 8)
    .map(item => ({
      score: Number(item.score.toFixed(4)),
      percent: Math.round(item.score * 100),
      product: {
        id: item.product.id,
        name: item.product.name,
        slug: item.product.slug,
        price: item.product.price,
        mrp: item.product.mrp,
        category: item.product.category,
        collections: item.product.collections?.length ? item.product.collections : [item.product.collection],
        colors: item.product.colors,
        material: item.product.material,
        details: item.product.description || `${item.product.material} · ${item.product.size}`,
        image: item.product.image,
        href: `/product/${encodeURIComponent(item.product.slug)}`,
      },
    }));

  await record(true, matches.length, ranked[0]?.score || 0);

  return NextResponse.json({
    matches,
    noResults: matches.length === 0,
    message: matches.length
      ? undefined
      : "No close match in the current collection. Try a clearer photo of the whole product, or search by name.",
    threshold,
    indexed: indexing.indexed,
    pending: indexing.pending,
    model: "gemini-embedding-2",
  });
}
