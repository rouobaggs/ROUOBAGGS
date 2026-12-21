import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Category/collection/product images are stored in a Supabase Storage bucket and
// served from its public URL. The service role key stays server-side only.
const MAX_BYTES = 5 * 1024 * 1024;

const FOLDERS = ["categories", "products"] as const;
type Folder = (typeof FOLDERS)[number];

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

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const folderValue = form?.get("folder");
  const folder: Folder = FOLDERS.includes(folderValue as Folder) ? (folderValue as Folder) : "categories";

  const admin = await requirePermission(folder === "products" ? "products" : "categories");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const baseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.SUPABASE_BUCKET || "rouo-images").trim();
  if (!baseUrl || !serviceKey || !bucket) {
    return NextResponse.json(
      { error: "Image storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local and restart the server." },
      { status: 503 },
    );
  }

  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image file to upload." }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "The chosen file is empty." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image is larger than 5 MB. Choose a smaller file." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = Object.values(TYPES).find(type => type.matches(bytes));
  if (!kind) return NextResponse.json({ error: "Only JPG, PNG or WebP images can be uploaded." }, { status: 415 });

  const path = `${folder}/${Date.now()}-${randomBytes(4).toString("hex")}.${kind.ext}`;
  const uploadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${path}`;

  let response: Response;
  try {
    response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "content-type": kind.mime,
        "cache-control": "31536000",
        "x-upsert": "false",
      },
      body: bytes,
    });
  } catch {
    return NextResponse.json({ error: "Could not reach Supabase Storage. Check SUPABASE_URL and your connection." }, { status: 502 });
  }

  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { message?: string; error?: string } | null;
    const reason = detail?.message || detail?.error || `HTTP ${response.status}`;
    const notFound = response.status === 404 || /bucket/i.test(reason);
    return NextResponse.json(
      {
        error: notFound
          ? `Upload failed: bucket "${bucket}" was not found in Supabase Storage. Create it as a public bucket.`
          : `Upload failed: ${reason}`,
      },
      { status: response.status === 400 || response.status === 404 ? 400 : 502 },
    );
  }

  const url = `${baseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${path}`;
  await logActivity(admin.email, "Uploaded image", path).catch(() => undefined);
  return NextResponse.json({ url, path });
}
