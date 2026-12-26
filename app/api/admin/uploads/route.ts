import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/admin/store";
import { deleteStoragePaths, publicStorageUrl, storageConfig, storagePathFromUrl } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Storefront images (products, categories/collections, editorial content and the
// brand logo) are stored in a Supabase Storage bucket and served from its public
// URL. The service role key stays server-side only. Product images are written
// under products/{productId}/ so a product's assets can be removed as a group.
const MAX_BYTES = 5 * 1024 * 1024;

const FOLDERS = ["categories", "products", "content", "brand"] as const;
type Folder = (typeof FOLDERS)[number];

const permissionForFolder = (folder: Folder) =>
  folder === "products" ? "products" : folder === "categories" ? "categories" : "content";

const TYPES: Record<string, { mime: string; ext: string; matches: (b: Uint8Array) => boolean }> = {
  jpg: {
    mime: "image/jpeg",
    ext: "jpg",
    matches: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  png: {
    mime: "image/png",
    ext: "png",
    matches: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  webp: {
    mime: "image/webp",
    ext: "webp",
    matches: b => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
};

const NOT_CONFIGURED =
  "Image storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment, create the public bucket, then restart the server.";

function notConfiguredResponse() {
  return NextResponse.json({ error: NOT_CONFIGURED, code: "storage_not_configured" }, { status: 503 });
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const folderValue = form?.get("folder");
  // Legacy callers that omit `folder` still land in categories/; any explicit
  // folder must be one of the managed ones.
  if (folderValue !== null && folderValue !== undefined && folderValue !== "" && !FOLDERS.includes(folderValue as Folder)) {
    return NextResponse.json({ error: "Unknown upload folder. Use products, categories, content or brand." }, { status: 400 });
  }
  const folder: Folder = FOLDERS.includes(folderValue as Folder) ? (folderValue as Folder) : "categories";

  const admin = await requirePermission(permissionForFolder(folder));
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const config = storageConfig();
  if (!config) return notConfiguredResponse();

  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image file to upload." }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "The chosen file is empty." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image is larger than 5 MB. Choose a smaller file." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = Object.values(TYPES).find(type => type.matches(bytes));
  if (!kind) return NextResponse.json({ error: "Only JPG, PNG or WebP images can be uploaded." }, { status: 415 });

  // products/{productId}/... keeps a product's photos together. A product that
  // has not been saved yet has no id, so its photos wait under products/drafts/.
  let prefix: string = folder;
  if (folder === "products") {
    const raw = String(form?.get("productId") ?? "").trim();
    prefix = /^\d+$/.test(raw) ? `products/${raw}` : "products/drafts";
  }

  const path = `${prefix}/${Date.now()}-${randomBytes(4).toString("hex")}.${kind.ext}`;
  const uploadUrl = `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${path.split("/").map(encodeURIComponent).join("/")}`;

  let response: Response;
  try {
    response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.serviceKey}`,
        apikey: config.serviceKey,
        "content-type": kind.mime,
        // Short CDN lifetime: a deleted product photo should disappear from the
        // public URL within minutes instead of lingering in Supabase's cache.
        "cache-control": "300",
        "x-upsert": "false",
      },
      body: bytes,
    });
  } catch {
    return NextResponse.json({ error: "Could not reach Supabase Storage. Check SUPABASE_URL and your connection." }, { status: 502 });
  }

  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
    const reason = detail?.message || detail?.error || `HTTP ${response.status}`;
    const notFound = response.status === 404 || /bucket/i.test(reason);
    return NextResponse.json(
      {
        error: notFound
          ? `Upload failed: bucket "${config.bucket}" was not found in Supabase Storage. Create it as a public bucket.`
          : `Upload failed: ${reason}`,
      },
      { status: response.status === 400 || response.status === 404 ? 400 : 502 },
    );
  }

  const url = publicStorageUrl(path, config);
  await logActivity(admin.email, "Uploaded image", path).catch(() => undefined);
  return NextResponse.json({ url, path });
}

// Called by the admin UI when a photo is removed from a product, category or
// content block, and by the product API when a product is deleted. Only objects
// inside our own bucket under one of the managed folders can be removed.
export async function DELETE(request: Request) {
  const url = new URL(request.url);
  let path = (url.searchParams.get("path") || "").trim();
  let fromUrl = (url.searchParams.get("url") || "").trim();
  if (!path && !fromUrl) {
    const body = (await request.json().catch(() => null)) as { path?: string; url?: string } | null;
    path = String(body?.path || "").trim();
    fromUrl = String(body?.url || "").trim();
  }

  const config = storageConfig();
  if (!config) return notConfiguredResponse();

  if (!path && fromUrl) {
    const derived = storagePathFromUrl(fromUrl, config);
    if (!derived) return NextResponse.json({ error: "That image is not stored in this site's storage bucket, so it was left untouched." }, { status: 400 });
    path = derived;
  }
  const folder = path && !path.includes("..") ? FOLDERS.find(entry => path.startsWith(`${entry}/`)) : undefined;
  if (!path || !folder) {
    return NextResponse.json({ error: "A valid products/, categories/, content/ or brand/ storage path is required." }, { status: 400 });
  }

  const admin = await requirePermission(permissionForFolder(folder));
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const result = await deleteStoragePaths([path]);
  if (result.failed.length) return NextResponse.json({ error: "Supabase Storage did not confirm the deletion. Try again." }, { status: 502 });
  await logActivity(admin.email, "Deleted image", path).catch(() => undefined);
  return NextResponse.json({ deleted: true, path });
}
