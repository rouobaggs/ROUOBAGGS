import { createHash } from "node:crypto";
import sharp from "sharp";

// Local visual features for ROUO image search. Nothing in this file calls a
// hosted model or a paid API: product and customer photos are decoded with
// sharp and turned into a compact descriptor on the server itself.
//
// The descriptor has five blocks; EMBEDDING_DIMENSIONS is derived from the
// block sizes below so the extractor, the index cache and the similarity
// function cannot drift apart (347 values in total):
//   1. HSV colour histograms (hue × saturation, value, saturation) -> 32 values
//   2. 4×4 spatial colour grid (mean RGB per cell)                 -> 48 values
//   3. 16×16 greyscale thumbnail (coarse shape / layout)           -> 256 values
//   4. Edge structure: gradient energy, coverage, 8 orientation
//      bins                                                         -> 10 values
//   5. Aspect ratio scalar (log-bucketed), the last value          ->  1 value
// `visualSimilarity` compares each block with a bounded 0..1 score, so the
// storefront's match percentage has a stable meaning.

export const EMBEDDING_MODEL = "rouo-local-visual-v1";
export const embeddingConfigured = () => true;

const SAMPLE = 64;
const GRID = 4;
const THUMB = 16;
const HUE_BINS = 12;
const VALUE_BINS = 4;
const SAT_BINS = 4;
const ORIENT_BINS = 8;

const HUE_STRIDE = HUE_BINS * 2; // hue is split by "is it saturated enough to trust the hue"
const OFFSET_HSV = 0;
const OFFSET_GRID = OFFSET_HSV + HUE_STRIDE + VALUE_BINS + SAT_BINS; // 32
const OFFSET_THUMB = OFFSET_GRID + GRID * GRID * 3; // 80
const OFFSET_EDGE = OFFSET_THUMB + THUMB * THUMB; // 336
const EDGE_BINS = 2 + ORIENT_BINS; // energy, coverage, orientation bins
const ASPECT_INDEX = OFFSET_EDGE + EDGE_BINS; // 346
export const EMBEDDING_DIMENSIONS = OFFSET_EDGE + EDGE_BINS + 1; // 347

export const isFatalEmbeddingCode = (_code: string) => false;

export const imageHash = (image: string): string => createHash("sha256").update(image).digest("hex");

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

export type FetchedImage = { buffer: Buffer; width: number; height: number } | { error: string; code: "bad_image" };

const looksLikeImage = (bytes: Buffer) =>
  (bytes[0] === 0xff && bytes[1] === 0xd8) || // JPEG
  (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) || // PNG
  (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[8] === 0x57); // WebP

/** Download a product photo. External hosts need no API key; the bytes are kept in memory only. */
export async function fetchImageBuffer(url: string): Promise<FetchedImage> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, { headers: { Accept: "image/*" }, cache: "no-store", signal: controller.signal });
    if (!res.ok) return { error: `Product photo could not be downloaded (${res.status}).`, code: "bad_image" };
    const length = Number(res.headers.get("content-length") || 0);
    if (length > MAX_SOURCE_BYTES) return { error: "Product photo is larger than 15 MB.", code: "bad_image" };
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > MAX_SOURCE_BYTES) return { error: "Product photo is larger than 15 MB.", code: "bad_image" };
    if (!looksLikeImage(buffer)) return { error: "Product photo is not a JPEG, PNG or WebP image.", code: "bad_image" };
    return { buffer, width: 0, height: 0 };
  } catch {
    return { error: "Product photo could not be downloaded before the timeout.", code: "bad_image" };
  } finally {
    clearTimeout(timer);
  }
}

type Pixel = { r: number; g: number; b: number };

function hsv(p: Pixel): { h: number; s: number; v: number } {
  const r = p.r / 255;
  const g = p.g / 255;
  const b = p.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta > 1e-6) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = (h / 6 + 1) % 1;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

const normalizeL1 = (values: number[]) => {
  const sum = values.reduce((total, value) => total + value, 0);
  return sum > 0 ? values.map(value => value / sum) : values;
};

/** Turn an image buffer into the fixed-length local descriptor. Throws when the image cannot be decoded. */
export async function extractFeatures(input: Buffer): Promise<number[]> {
  const meta = await sharp(input, { failOn: "error" }).rotate().metadata();
  const aspect = meta.width && meta.height ? meta.width / meta.height : 1;

  const { data, info } = await sharp(input, { failOn: "error" })
    .rotate()
    .flatten({ background: { r: 250, g: 246, b: 242 } })
    .resize(SAMPLE, SAMPLE, { fit: "cover", position: "centre" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const channels = info.channels;
  if (channels < 3 || data.length < SAMPLE * SAMPLE * channels) throw new Error("Image could not be decoded to RGB pixels.");

  const pixels: Pixel[] = new Array(SAMPLE * SAMPLE);
  for (let i = 0; i < SAMPLE * SAMPLE; i++) {
    pixels[i] = { r: data[i * channels], g: data[i * channels + 1], b: data[i * channels + 2] };
  }

  // 1. Colour histograms -----------------------------------------------------
  const hueSat = new Array(HUE_STRIDE).fill(0);
  const valueHist = new Array(VALUE_BINS).fill(0);
  const satHist = new Array(SAT_BINS).fill(0);
  for (const pixel of pixels) {
    const { h, s, v } = hsv(pixel);
    // Near-grey pixels have a meaningless hue, so they share one "neutral" bucket
    // instead of scattering counts across the hue wheel.
    const hueBin = s < 0.18 ? 0 : Math.min(HUE_BINS - 1, Math.floor(h * HUE_BINS)) + 1;
    const satBand = s >= 0.45 ? 1 : 0;
    hueSat[satBand * HUE_BINS + Math.min(HUE_BINS - 1, hueBin === 0 ? 0 : hueBin - 1)] += 1;
    valueHist[Math.min(VALUE_BINS - 1, Math.floor(v * VALUE_BINS))] += 1;
    satHist[Math.min(SAT_BINS - 1, Math.floor(s * SAT_BINS))] += 1;
  }
  const hsvBlock = [...normalizeL1(hueSat), ...normalizeL1(valueHist), ...normalizeL1(satHist)];

  // 2. Spatial colour grid ---------------------------------------------------
  const cell = SAMPLE / GRID;
  const grid = new Array(GRID * GRID * 3).fill(0);
  for (let y = 0; y < SAMPLE; y++) {
    for (let x = 0; x < SAMPLE; x++) {
      const index = (Math.floor(y / cell) * GRID + Math.floor(x / cell)) * 3;
      const pixel = pixels[y * SAMPLE + x];
      grid[index] += pixel.r;
      grid[index + 1] += pixel.g;
      grid[index + 2] += pixel.b;
    }
  }
  const cellArea = cell * cell;
  const gridBlock = grid.map(value => value / cellArea / 255);

  // 3. Greyscale thumbnail ---------------------------------------------------
  const grey = new Float32Array(SAMPLE * SAMPLE);
  for (let i = 0; i < pixels.length; i++) {
    grey[i] = (0.299 * pixels[i].r + 0.587 * pixels[i].g + 0.114 * pixels[i].b) / 255;
  }
  const step = SAMPLE / THUMB;
  const thumbBlock = new Array(THUMB * THUMB).fill(0);
  for (let ty = 0; ty < THUMB; ty++) {
    for (let tx = 0; tx < THUMB; tx++) {
      let total = 0;
      let count = 0;
      for (let y = Math.floor(ty * step); y < Math.floor((ty + 1) * step); y++) {
        for (let x = Math.floor(tx * step); x < Math.floor((tx + 1) * step); x++) {
          total += grey[y * SAMPLE + x];
          count += 1;
        }
      }
      thumbBlock[ty * THUMB + tx] = count ? total / count : 0;
    }
  }

  // 4. Edge structure --------------------------------------------------------
  const orientation = new Array(ORIENT_BINS).fill(0);
  let energy = 0;
  let strong = 0;
  let counted = 0;
  for (let y = 1; y < SAMPLE - 1; y++) {
    for (let x = 1; x < SAMPLE - 1; x++) {
      const gx = grey[y * SAMPLE + x + 1] - grey[y * SAMPLE + x - 1];
      const gy = grey[(y + 1) * SAMPLE + x] - grey[(y - 1) * SAMPLE + x];
      const magnitude = Math.sqrt(gx * gx + gy * gy);
      energy += magnitude;
      if (magnitude > 0.12) strong += 1;
      counted += 1;
      if (magnitude > 0.04) {
        const angle = (Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI); // 0..1
        orientation[Math.min(ORIENT_BINS - 1, Math.floor(angle * ORIENT_BINS))] += magnitude;
      }
    }
  }
  const edgeBlock = [energy / counted, strong / counted, ...normalizeL1(orientation)];
  // Aspect similarity is bucketed by log scale so 1:1 vs 4:3 is close while 1:1 vs 16:9 is not.
  const aspectScalar = Math.min(1, Math.log(Math.max(0.2, aspect)) / Math.log(4) + 0.5);

  return [...hsvBlock, ...gridBlock, ...thumbBlock, ...edgeBlock, aspectScalar];
}

/** Bounded 0..1 similarity between two descriptors. 1 means identical. */
export function visualSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length < EMBEDDING_DIMENSIONS) return 0;

  const l1 = (start: number, length: number) => {
    let diff = 0;
    for (let i = 0; i < length; i++) diff += Math.abs(a[start + i] - b[start + i]);
    return Math.max(0, 1 - diff / 2);
  };
  const mae = (start: number, length: number) => {
    let diff = 0;
    for (let i = 0; i < length; i++) diff += Math.abs(a[start + i] - b[start + i]);
    return Math.max(0, 1 - diff / length);
  };

  const colour = l1(OFFSET_HSV, HUE_STRIDE + VALUE_BINS + SAT_BINS);
  const spatial = mae(OFFSET_GRID, GRID * GRID * 3);
  const thumb = mae(OFFSET_THUMB, THUMB * THUMB);
  const energy = l1(OFFSET_EDGE, 2);
  const orientation = l1(OFFSET_EDGE + 2, ORIENT_BINS);
  const structure = 0.45 * energy + 0.55 * orientation;
  const aspect = 1 - Math.abs(a[ASPECT_INDEX] - b[ASPECT_INDEX]);

  return Math.min(1, Math.max(0, 0.42 * colour + 0.18 * spatial + 0.16 * thumb + 0.14 * structure + 0.1 * aspect));
}
