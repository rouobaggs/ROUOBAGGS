// On-device visual matching: extracts a colour histogram + brightness profile
// from any image (uploaded photo or product image) and ranks products by
// histogram similarity. No image leaves the browser, no paid service needed.
// For production scale, swap computeEmbedding() for a CLIP embedding service
// and keep the same ranking interface.
export type Embedding = { hist: Float32Array; avg: [number, number, number] };

export async function embeddingFromSrc(src: string): Promise<Embedding | null> {
  try {
    const img = await loadImage(src);
    return embeddingFromImage(img);
  } catch { return null; }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("load"));
    img.src = src;
  });
}

export function embeddingFromImage(img: HTMLImageElement): Embedding {
  const S = 48;
  const canvas = document.createElement("canvas");
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, S, S);
  const data = ctx.getImageData(0, 0, S, S).data;
  // 4x4x4 RGB histogram (64 bins), normalised.
  const hist = new Float32Array(64);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i], G = data[i+1], B = data[i+2];
    hist[((R>>6)<<4) | ((G>>6)<<2) | (B>>6)]++;
    r += R; g += G; b += B; n++;
  }
  for (let i = 0; i < 64; i++) hist[i] /= n;
  return { hist, avg: [r/n/255, g/n/255, b/n/255] };
}

export function similarity(a: Embedding, b: Embedding): number {
  // Histogram intersection (0..1) blended with average-colour closeness.
  let inter = 0;
  for (let i = 0; i < 64; i++) inter += Math.min(a.hist[i], b.hist[i]);
  const dist = Math.hypot(a.avg[0]-b.avg[0], a.avg[1]-b.avg[1], a.avg[2]-b.avg[2]);
  const colourScore = Math.max(0, 1 - dist / 1.2);
  return Math.round((inter * 0.75 + colourScore * 0.25) * 100);
}

export function dominantColourName(e: Embedding): string {
  // Map the strongest hue region of the histogram to a catalogue colour word.
  let best = 0, idx = 0;
  for (let i = 0; i < 64; i++) if (e.hist[i] > best) { best = e.hist[i]; idx = i; }
  const R = ((idx >> 4) & 3) * 85, G = ((idx >> 2) & 3) * 85, B = (idx & 3) * 85;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  if (max < 60) return "Black";
  if (max - min < 28) return max > 170 ? "Cream" : "Brown";
  if (R >= G && R >= B) return max > 190 && G > 130 ? "Peach" : (G > 120 ? "Tan" : "Red");
  if (G >= R && G >= B) return "Green";
  return "Black";
}
