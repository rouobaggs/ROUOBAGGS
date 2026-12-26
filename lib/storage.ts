// Server-only helpers for the Supabase Storage bucket that holds product and
// category images. Every function reads the environment lazily so the app can
// start, build and render without storage credentials; uploads then fail with a
// clear, actionable message instead of crashing the process.

export type StorageConfig = { baseUrl: string; serviceKey: string; bucket: string };

export function storageConfig(): StorageConfig | null {
  const baseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.SUPABASE_BUCKET || "rouo-images").trim();
  if (!baseUrl || !serviceKey || !bucket) return null;
  return { baseUrl, serviceKey, bucket };
}

export const storageConfigured = () => Boolean(storageConfig());

const encodePath = (path: string) => path.split("/").filter(Boolean).map(encodeURIComponent).join("/");

/** Public URL for an object inside the configured bucket. */
export function publicStorageUrl(path: string, config: StorageConfig | null = storageConfig()): string | null {
  if (!config) return null;
  return `${config.baseUrl}/storage/v1/object/public/${encodeURIComponent(config.bucket)}/${encodePath(path)}`;
}

/** Path of an object inside our bucket, or null when the URL is external or in another bucket. */
export function storagePathFromUrl(url: string | undefined | null, config: StorageConfig | null = storageConfig()): string | null {
  if (!url || !config) return null;
  const marker = `/storage/v1/object/public/${encodeURIComponent(config.bucket)}/`;
  const signedMarker = `/storage/v1/object/sign/${encodeURIComponent(config.bucket)}/`;
  const index = url.indexOf(marker) >= 0 ? url.indexOf(marker) + marker.length : url.indexOf(signedMarker) >= 0 ? url.indexOf(signedMarker) + signedMarker.length : -1;
  if (index < 0) return null;
  const raw = url.slice(index).split("?")[0];
  try {
    const path = raw.split("/").map(decodeURIComponent).join("/");
    // Never allow traversal outside the bucket.
    return path.includes("..") ? null : path;
  } catch {
    return null;
  }
}

/** Remove one or more objects. Missing objects (404) are treated as already deleted. */
export async function deleteStoragePaths(paths: string[]): Promise<{ deleted: string[]; failed: string[] }> {
  const config = storageConfig();
  const clean = [...new Set(paths.filter(path => path && !path.includes("..")))];
  const result = { deleted: [] as string[], failed: [] as string[] };
  if (!config || !clean.length) return result;

  for (const path of clean) {
    try {
      const res = await fetch(`${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${encodePath(path)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${config.serviceKey}`, apikey: config.serviceKey },
        cache: "no-store",
      });
      if (res.ok || res.status === 404) result.deleted.push(path);
      else result.failed.push(path);
    } catch {
      result.failed.push(path);
    }
  }
  return result;
}
