import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { readAllProducts, writeAllProducts } from "@/lib/admin/data";
import { logActivity } from "@/lib/admin/store";
import { readTaxonomy } from "@/lib/taxonomy";
import { slugify, withLock } from "@/lib/server-store";
import { uniqueProducts } from "@/lib/filter-products";
import { deleteStoragePaths, storagePathFromUrl } from "@/lib/storage";
import type { Product, ProductVariant } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const count = (value: unknown, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : fallback;
};

function cleanList(value: unknown, max: number): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\n,]/)
      : [];
  return [...new Set(raw.map(entry => String(entry).trim()).filter(Boolean))].slice(0, max);
}

function cleanVariants(value: unknown, fallback: ProductVariant[] = []): ProductVariant[] {
  if (!Array.isArray(value)) return fallback;
  return value
    .filter(entry => entry && typeof entry === "object" && text((entry as ProductVariant).colour, 40))
    .slice(0, 20)
    .map(entry => {
      const variant = entry as ProductVariant;
      return {
        colour: text(variant.colour, 40),
        sku: text(variant.sku, 40),
        stock: count(variant.stock),
        ...(text(variant.image, 600) ? { image: text(variant.image, 600) } : {}),
      };
    });
}

export async function GET() {
  if (!(await requirePermission("products"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }
  const [products, taxonomy] = await Promise.all([readAllProducts(), readTaxonomy()]);
  return NextResponse.json({ products, taxonomy });
}

export async function POST(request: Request) {
  const admin = await requirePermission("products");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as (Partial<Product> & { id?: number }) | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid product data" }, { status: 400 });

  const result = await withLock("catalog.json", async () => {
    const products = await readAllProducts();
    const id = Number(body.id);
    const existing = id ? products.find(product => product.id === id) : undefined;
    if (id && !existing) return { error: "That product no longer exists.", status: 404 };

    const name = text(body.name ?? existing?.name, 120);
    const category = text(body.category ?? existing?.category, 60);
    const collection = text(body.collection ?? existing?.collection, 60);
    if (!name || !category || !collection) {
      return { error: "Enter a product name, category and collection.", status: 400 };
    }

    const mrp = Number(body.mrp ?? existing?.mrp ?? 0);
    const price = Number(body.price ?? existing?.price ?? 0);
    if (!Number.isFinite(mrp) || !Number.isFinite(price) || price < 0 || mrp < 0) {
      return { error: "Enter valid prices.", status: 400 };
    }
    if (price > mrp) return { error: "The selling price cannot be higher than the MRP.", status: 400 };

    const stock = count(body.stock ?? existing?.stock);
    const nextId = existing?.id ?? Math.max(0, ...products.map(product => product.id)) + 1;
    const sku = text(body.sku ?? existing?.sku, 40) || `RO-${slugify(name).slice(0, 8).toUpperCase()}-${nextId}`;
    if (products.some(product => product.id !== existing?.id && product.sku.toLowerCase() === sku.toLowerCase())) {
      return { error: `SKU ${sku} is already used by another product.`, status: 409 };
    }

    const images = cleanList(body.images ?? existing?.images ?? body.image ?? existing?.image, 10);
    const primary = text(body.image, 600) || images[0] || existing?.image || "";
    const colours = cleanList(body.colors ?? existing?.colors, 24);
    const collections = cleanList(body.collections ?? existing?.collections ?? collection, 8);
    const variants = cleanVariants(body.variants, existing?.variants || []);

    const product: Product = {
      ...(existing || {}),
      id: nextId,
      name,
      slug: text(body.slug ?? existing?.slug, 120) || slugify(name),
      sku,
      category,
      subcategory: text(body.subcategory ?? existing?.subcategory, 60) || undefined,
      collection,
      collections: collections.length ? collections : [collection],
      colors: colours,
      mrp,
      price,
      stock,
      material: text(body.material ?? existing?.material, 80),
      size: text(body.size ?? existing?.size, 80),
      strap: text(body.strap ?? existing?.strap, 80),
      description: text(body.description ?? existing?.description, 2000) || undefined,
      image: primary,
      images: images.length ? images : primary ? [primary] : [],
      variants,
      bestseller: body.bestseller !== undefined ? Boolean(body.bestseller) : Boolean(existing?.bestseller),
      newArrival: body.newArrival !== undefined ? Boolean(body.newArrival) : Boolean(existing?.newArrival),
      active: body.active !== undefined ? Boolean(body.active) : existing?.active !== false,
      available: stock > 0,
      sellerId: text(body.sellerId ?? existing?.sellerId, 40) || undefined,
      approvalStatus:
        body.approvalStatus === "PENDING" || body.approvalStatus === "REJECTED" || body.approvalStatus === "APPROVED"
          ? body.approvalStatus
          : existing?.approvalStatus || "APPROVED",
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    const next = existing
      ? products.map(entry => (entry.id === existing.id ? product : entry))
      : [product, ...products];
    await writeAllProducts(next);
    await logActivity(admin.email, existing ? "Updated product" : "Created product", `${product.name} (${product.sku})`);
    return { product, products: next };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export async function PATCH(request: Request) {
  const admin = await requirePermission("products");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as
    | { id?: number; active?: boolean; stock?: number; approvalStatus?: string }
    | null;
  const id = Number(body?.id);
  if (!id) return NextResponse.json({ error: "Product id required" }, { status: 400 });

  const result = await withLock("catalog.json", async () => {
    const products = await readAllProducts();
    const product = products.find(entry => entry.id === id);
    if (!product) return { error: "That product no longer exists.", status: 404 };

    if (typeof body?.active === "boolean") product.active = body.active;
    if (body?.stock !== undefined) {
      product.stock = count(body.stock);
      product.available = product.stock > 0;
    }
    if (body?.approvalStatus === "APPROVED" || body?.approvalStatus === "REJECTED" || body?.approvalStatus === "PENDING") {
      product.approvalStatus = body.approvalStatus;
    }
    await writeAllProducts(products);
    await logActivity(
      admin.email,
      body?.approvalStatus ? `Product ${body.approvalStatus.toLowerCase()}` : body?.active === false ? "Hid product" : "Updated product stock",
      `${product.name} (${product.sku})`,
    );
    return { product };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export async function DELETE(request: Request) {
  const admin = await requirePermission("products");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Product id required" }, { status: 400 });

  const result = await withLock("catalog.json", async () => {
    const products = await readAllProducts();
    const product = products.find(entry => entry.id === id);
    if (!product) return { error: "That product no longer exists.", status: 404 };
    const next = uniqueProducts(products.filter(entry => entry.id !== id));
    await writeAllProducts(next);
    await logActivity(admin.email, "Deleted product", `${product.name} (${product.sku})`);
    return {
      success: true,
      products: next,
      // Photos uploaded from the admin panel live under products/{id}/. External
      // links (Unsplash etc.) are not in our bucket and are left untouched.
      storagePaths: [...new Set([product.image, ...(product.images || []), ...(product.variants || []).map(variant => variant.image || "")])]
        .map(url => storagePathFromUrl(url))
        .filter((path): path is string => Boolean(path)),
    };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { storagePaths, ...payload } = result;
  const cleanup = storagePaths.length ? await deleteStoragePaths(storagePaths) : { deleted: [], failed: [] };
  if (cleanup.failed.length) {
    await logActivity(admin.email, "Storage cleanup incomplete", `${cleanup.failed.length} image(s) for deleted product`).catch(() => undefined);
  }
  return NextResponse.json({ ...payload, storageDeleted: cleanup.deleted.length, storageFailed: cleanup.failed.length });
}
