import type { Product } from "@/lib/catalog";
import { readJson, withLock, writeJson } from "@/lib/server-store";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  embedImage,
  embeddingConfigured,
  fetchImagePart,
  imageHash,
  isFatalEmbeddingCode,
} from "@/lib/embeddings";

export type VisualEntry = {
  imageHash: string;
  image: string;
  vector: number[];
  updatedAt: string;
};

export type VisualIndex = {
  model: string;
  dimensions: number;
  updatedAt: string;
  entries: Record<string, VisualEntry>;
};

export type IndexReport = {
  configured: boolean;
  total: number;
  indexed: number;
  pending: number;
  embedded: number;
  skipped: number;
  failed: { id: number; name: string; error: string }[];
  // Set when Google rejects the key or billing; the remaining photos are skipped.
  fatal: string | null;
  updatedAt: string;
};

const INDEX_FILE = "visual-index.json";
const LOCK = "visual-index.json";

const emptyIndex = (): VisualIndex => ({
  model: EMBEDDING_MODEL,
  dimensions: EMBEDDING_DIMENSIONS,
  updatedAt: "",
  entries: {},
});

export async function readVisualIndex(): Promise<VisualIndex> {
  const stored = await readJson<VisualIndex | null>(INDEX_FILE, null);
  if (!stored || stored.model !== EMBEDDING_MODEL || stored.dimensions !== EMBEDDING_DIMENSIONS) return emptyIndex();
  if (!stored.entries || typeof stored.entries !== "object") return emptyIndex();
  return { ...emptyIndex(), ...stored, entries: stored.entries };
}

function freshEntry(entry: VisualEntry | undefined, product: Product): boolean {
  return Boolean(
    entry &&
      entry.imageHash === imageHash(product.image) &&
      entry.image === product.image &&
      Array.isArray(entry.vector) &&
      entry.vector.length === EMBEDDING_DIMENSIONS,
  );
}

export async function visualIndexStatus(products: Product[]) {
  const index = await readVisualIndex();
  const total = products.length;
  const indexed = products.filter(product => freshEntry(index.entries[String(product.id)], product)).length;
  return {
    configured: embeddingConfigured(),
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    total,
    indexed,
    pending: total - indexed,
    updatedAt: index.updatedAt,
  };
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const position = cursor++;
      results[position] = await task(items[position]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker));
  return results;
}

// Embeds only product photos that are new or whose URL changed. Unchanged
// photos are never sent to Gemini again. Newly added products are picked up
// automatically the next time anything asks for the index.
export async function indexProducts(
  products: Product[],
  options: { max?: number; force?: boolean; concurrency?: number } = {},
): Promise<IndexReport> {
  const configured = embeddingConfigured();
  const before = await readVisualIndex();
  const pendingFor = (index: VisualIndex) =>
    products.filter(product => options.force || !freshEntry(index.entries[String(product.id)], product));

  const failed: IndexReport["failed"] = [];
  let embedded = 0;
  let fatal: string | null = null;
  const skipped = products.length - pendingFor(before).length;

  if (!configured) {
    return {
      configured,
      total: products.length,
      indexed: products.length - pendingFor(before).length,
      pending: pendingFor(before).length,
      embedded,
      skipped,
      failed,
      fatal: null,
      updatedAt: before.updatedAt,
    };
  }

  const queue = pendingFor(before).slice(0, options.max ?? 12);
  const succeeded: Record<string, VisualEntry> = {};

  await mapWithConcurrency(queue, options.concurrency ?? 3, async product => {
    // Once Google says the key or billing is wrong, every remaining photo would
    // fail the same way. Stop instead of sending 12 doomed requests.
    if (fatal) return;
    const part = await fetchImagePart(product.image);
    if ("error" in part) {
      failed.push({ id: product.id, name: product.name, error: part.error });
      return;
    }
    const result = await embedImage(part);
    if ("error" in result) {
      failed.push({ id: product.id, name: product.name, error: result.error });
      if (isFatalEmbeddingCode(result.code)) fatal = result.code;
      return;
    }
    succeeded[String(product.id)] = {
      imageHash: imageHash(product.image),
      image: product.image,
      vector: result.vector,
      updatedAt: new Date().toISOString(),
    };
    embedded += 1;
  });

  const index = await withLock(LOCK, async () => {
    const latest = await readVisualIndex();
    if (options.force) {
      for (const product of queue) delete latest.entries[String(product.id)];
    }
    Object.assign(latest.entries, succeeded);
    // Drop entries for products that were deleted, and entries that no longer
    // match the current photo so they cannot be matched by mistake.
    const live = new Set(products.map(product => String(product.id)));
    for (const key of Object.keys(latest.entries)) {
      const product = products.find(entry => String(entry.id) === key);
      if (!live.has(key) || !product || latest.entries[key].imageHash !== imageHash(product.image)) {
        if (!succeeded[key]) delete latest.entries[key];
      }
    }
    latest.model = EMBEDDING_MODEL;
    latest.dimensions = EMBEDDING_DIMENSIONS;
    latest.updatedAt = new Date().toISOString();
    await writeJson(INDEX_FILE, latest);
    return latest;
  });

  const indexed = products.filter(product => freshEntry(index.entries[String(product.id)], product)).length;
  return {
    configured,
    total: products.length,
    indexed,
    pending: products.length - indexed,
    embedded,
    skipped,
    failed,
    fatal,
    updatedAt: index.updatedAt,
  };
}

export async function freshEntries(products: Product[]): Promise<{ product: Product; vector: number[] }[]> {
  const index = await readVisualIndex();
  return products
    .map(product => ({ product, entry: index.entries[String(product.id)] }))
    .filter(({ product, entry }) => freshEntry(entry, product))
    .map(({ product, entry }) => ({ product, vector: entry!.vector }));
}
