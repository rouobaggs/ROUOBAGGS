import { NextResponse } from "next/server";
import { getCatalogue } from "@/lib/server-data";
import { EMBEDDING_MODEL, extractFeatures, visualSimilarity } from "@/lib/embeddings";
import { freshEntries, indexProducts } from "@/lib/visual-index";
import { cropToBox, detectBag } from "@/lib/vision/detect";
import { visibleProducts } from "@/lib/filter-products";
import { appendSearchLog, readSearchLogs, readSettings } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Visual search with zero paid AI credits.
//   1. YOLO (ONNX, optional local model) finds and crops the bag.
//   2. The cropped photo becomes a compact local descriptor (colour histograms,
//      spatial colour grid, greyscale thumbnail, edge structure, aspect ratio).
//   3. The descriptor is compared with the cached descriptors of the catalogue.
// Nothing here calls Gemini, OpenAI or any hosted vision service.

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  const started = Date.now();
  const settings = await readSettings();
  const config = settings.imageSearch;
  const maxBytes = Math.min(Math.max(Number(config.maxUploadMb) || 8, 1), 20) * 1024 * 1024;
  const threshold = Math.min(Math.max(Number(config.threshold) || Number(process.env.VISUAL_MATCH_THRESHOLD) || 0.5, 0.2), 0.95);

  // Every attempt is recorded, including the ones rejected before any work is
  // done, so the admin analytics tell the truth about failures.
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
    return NextResponse.json({ error: "Visual search is paused by the store team. Search by name instead.", code: "disabled" }, { status: 503 });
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

  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes + 64 * 1024) {
    await record(false, 0, 0, "too_large");
    return NextResponse.json({ error: `That photo is larger than ${Math.round(maxBytes / (1024 * 1024))} MB. Choose a smaller image.` }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    await record(false, 0, 0, "invalid_upload");
    return NextResponse.json({ error: "The upload could not be read. Choose a JPG, PNG or WebP photo." }, { status: 400 });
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
    return NextResponse.json({ error: `That photo is larger than ${Math.round(maxBytes / (1024 * 1024))} MB. Choose a smaller image.` }, { status: 413 });
  }
  if (!ACCEPTED_TYPES.has(file.type)) {
    await record(false, 0, 0, "format");
    return NextResponse.json({ error: "Use a JPG, PNG or WebP photo. Other formats are converted in the browser before upload." }, { status: 415 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Layer 1 - YOLO crop (falls back to the full photo when no model is installed
  // or no bag is found above the confidence threshold).
  const detection = await detectBag(buffer);
  let queryBuffer: Buffer<ArrayBufferLike> = buffer;
  let cropped = false;
  if (detection.box) {
    const crop = await cropToBox(buffer, detection.box);
    if (crop) {
      queryBuffer = crop;
      cropped = true;
    }
  }

  // Layer 2 - local descriptor for the customer's photo.
  let queryVector: number[];
  try {
    queryVector = await extractFeatures(queryBuffer);
  } catch {
    // A crop can occasionally be too small to decode cleanly; retry the full photo.
    try {
      queryVector = await extractFeatures(buffer);
      cropped = false;
    } catch {
      await record(false, 0, 0, "bad_image");
      return NextResponse.json({ error: "That image could not be read. Try a JPG, PNG or WebP photo under the size limit." }, { status: 400 });
    }
  }

  // Layer 3 - compare with the catalogue. New or changed product photos are
  // indexed lazily here, so admin additions are searchable without a manual step.
  const products = visibleProducts(await getCatalogue()).filter(product => Boolean(product.image));
  const indexing = await indexProducts(products, { max: 12, concurrency: 2 });
  if (indexing.indexed === 0 && indexing.embedded === 0) {
    await record(false, 0, 0, "index_unavailable");
    return NextResponse.json(
      {
        error: indexing.failed[0]?.error
          ? `The product index could not be built. ${indexing.failed[0].error}`
          : "The product index could not be built. Check that the product photos are reachable.",
        code: "index_unavailable",
        failed: indexing.failed.slice(0, 3).map(item => ({ name: item.name, error: item.error })),
      },
      { status: 503 },
    );
  }

  const entries = await freshEntries(products);
  const ranked = entries
    .map(({ product, vector }) => ({ product, score: visualSimilarity(queryVector, vector) }))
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
    message: matches.length ? undefined : "No close match in the current collection. Try a clearer photo of the whole bag, or search by name.",
    threshold,
    indexed: indexing.indexed,
    pending: indexing.pending,
    model: EMBEDDING_MODEL,
    free: true,
    detection: {
      detector: detection.detector,
      used: cropped,
      label: detection.box?.label ?? null,
      confidence: detection.box?.confidence ?? null,
      box: detection.box ? { left: detection.box.left, top: detection.box.top, width: detection.box.width, height: detection.box.height } : null,
      note: detection.reason ?? null,
    },
  });
}
