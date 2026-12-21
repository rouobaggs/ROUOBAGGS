import { createHash } from "node:crypto";

// Gemini multimodal embeddings. One model, one vector space: product photos and
// customer uploads are embedded the same way, so a photo of a bag can be ranked
// against the catalogue directly.
export const EMBEDDING_MODEL = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 1536;
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type ImagePart = { base64: string; mimeType: "image/jpeg" | "image/png" };
export type EmbeddingResult =
  | { vector: number[] }
  | { error: string; status: number; code: "missing_key" | "rate_limited" | "bad_image" | "api_error" | "billing" | "auth" };

// 403/401 mean the key or its project is the problem, not the photo. These are
// fatal for a whole indexing run, so callers stop instead of retrying 12 photos.
export const isFatalEmbeddingCode = (code: string) => code === "auth" || code === "billing" || code === "missing_key";

export const embeddingConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

export const imageHash = (image: string) => createHash("sha256").update(image).digest("hex");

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

export async function fetchImagePart(url: string): Promise<ImagePart | { error: string; code: "bad_image" }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, {
      headers: { Accept: "image/jpeg,image/png" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return { error: `Product photo could not be downloaded (${res.status}).`, code: "bad_image" };
    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (mimeType !== "image/jpeg" && mimeType !== "image/png") {
      return { error: `Product photo is ${mimeType || "an unknown type"}; Gemini accepts JPEG or PNG.`, code: "bad_image" };
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return { error: "Product photo is larger than 8 MB.", code: "bad_image" };
    return { base64: bytes.toString("base64"), mimeType };
  } catch {
    return { error: "Product photo could not be downloaded before the timeout.", code: "bad_image" };
  } finally {
    clearTimeout(timer);
  }
}

// The key stays on the server. Nothing about it is sent to the browser; callers
// receive either a vector or a safe error message.
export async function embedImage(part: ImagePart): Promise<EmbeddingResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      error: "Visual search is not configured yet. Add GEMINI_API_KEY to the server environment and rebuild the index.",
      status: 503,
      code: "missing_key",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40_000);
  try {
    const res = await fetch(`${API_ROOT}/${EMBEDDING_MODEL}:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({
        model: `models/${EMBEDDING_MODEL}`,
        content: { parts: [{ inline_data: { mime_type: part.mimeType, data: part.base64 } }] },
        output_dimensionality: EMBEDDING_DIMENSIONS,
      }),
    });

    const data = (await res.json().catch(() => null)) as
      | { embedding?: { values?: unknown }; embeddings?: { values?: unknown }[]; error?: { message?: string } }
      | null;

    if (!res.ok) {
      const message = data?.error?.message || "";
      if (res.status === 429) {
        return { error: "Gemini's rate limit was reached. Please try again in a minute.", status: 429, code: "rate_limited" };
      }
      // 400 is used for both a rejected image and an invalid API key, so check
      // the message before blaming the customer's photo.
      if (res.status === 400 && !/api key|credential|permission|not valid/i.test(message)) {
        return { error: "That image could not be read. Try a JPG or PNG under 8 MB.", status: 400, code: "bad_image" };
      }
      console.error("Gemini embedding failed", res.status, message.slice(0, 300));

      // Google reports a project without a usable free tier as 403, exactly like
      // a revoked key. The message tells them apart, so the owner gets a fix
      // they can act on instead of "check your API key".
      if (/billing|free tier|paid tier|quota project/i.test(message)) {
        return {
          error:
            "This Gemini project has no usable free tier, so embeddings are switched off. Enable billing on the project that owns GEMINI_API_KEY at aistudio.google.com/billing, or use a key from a project where the free tier is available.",
          status: 402,
          code: "billing",
        };
      }
      if (res.status === 401 || res.status === 403 || /api key|credential|permission|not valid|disabled/i.test(message)) {
        return {
          error: "Gemini rejected the server's API key or project. Check GEMINI_API_KEY and that the Gemini API is enabled for it.",
          status: 502,
          code: "auth",
        };
      }
      return {
        error:
          res.status === 404
            ? `The ${EMBEDDING_MODEL} model is not available to this API key. Check the Gemini project and model access.`
            : "Gemini could not create an embedding right now. Please try again.",
        status: 502,
        code: "api_error",
      };
    }

    const values = Array.isArray(data?.embedding?.values)
      ? data.embedding.values
      : Array.isArray(data?.embeddings?.[0]?.values)
        ? data.embeddings[0].values
        : null;

    if (!values || !values.length || !values.every(value => typeof value === "number")) {
      console.error("Gemini returned an unexpected embedding shape");
      return { error: "Gemini returned an unexpected embedding. Please try again.", status: 502, code: "api_error" };
    }

    return { vector: values as number[] };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "AbortError";
    return {
      error: timeout ? "Gemini took too long to answer. Please try again." : "Could not reach Gemini. Check the server connection.",
      status: timeout ? 504 : 502,
      code: "api_error",
    };
  } finally {
    clearTimeout(timer);
  }
}
