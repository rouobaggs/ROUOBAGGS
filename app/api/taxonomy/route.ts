import { NextResponse } from "next/server";
import { z } from "zod";
import type { Product } from "@/lib/catalog";
import { products as seedProducts } from "@/lib/catalog";
import { readJson, slugify, withLock, writeJson } from "@/lib/server-store";
import { readTaxonomy, writeTaxonomy, type TaxonomyItem } from "@/lib/taxonomy";
import { countCategory, countCollection, uniqueProducts } from "@/lib/filter-products";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/admin/store";

export const runtime = "nodejs";

const kind = z.enum(["category", "collection"]);

async function catalog(): Promise<Product[]> {
  const products = await readJson<Product[] | null>("catalog.json", null);
  return uniqueProducts(Array.isArray(products) && products.length ? products : seedProducts);
}

// Counts use the same predicate as the storefront filters, so the number shown
// beside a category always equals the products that open from it. A
// subcategory counts products explicitly filed under it.
function countFor(products: Product[], item: TaxonomyItem, type: "category" | "collection"): number {
  if (item.slug === "") return 0;
  if (type === "category") {
    if (item.parent) {
      return products.filter(product => (product.subcategory || "").toLowerCase() === item.name.toLowerCase()).length;
    }
    return countCategory(products, item.name);
  }
  return countCollection(products, item.name);
}

export async function GET() {
  const [taxonomy, products] = await Promise.all([readTaxonomy(), catalog()]);
  return NextResponse.json({
    categories: taxonomy.categories.map(item => ({ ...item, count: countFor(products, item, "category") })),
    collections: taxonomy.collections.map(item => ({ ...item, count: countFor(products, item, "collection") })),
  });
}

const optionalText = z.string().trim().max(600).optional();
const optionalDescription = z.string().trim().max(300).optional();

const createSchema = z.object({
  kind,
  name: z.string().trim().min(2).max(40),
  parent: z.string().trim().max(40).nullable().optional(),
  image: optionalText,
  description: optionalDescription,
  order: z.number().int().min(0).max(999).optional(),
});

export async function POST(request: Request) {
  const admin = await requirePermission("categories");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a name between 2 and 40 characters" }, { status: 400 });

  const taxonomy = await readTaxonomy();
  const list = taxonomy[parsed.data.kind === "category" ? "categories" : "collections"];
  if (list.some(item => item.name.toLowerCase() === parsed.data.name.toLowerCase())) {
    return NextResponse.json({ error: `“${parsed.data.name}” already exists` }, { status: 409 });
  }

  const parent = parsed.data.parent?.trim() || null;
  if (parsed.data.kind === "collection" && parent) {
    return NextResponse.json({ error: "Collections do not have subcategories." }, { status: 400 });
  }
  if (parent) {
    const parentItem = list.find(item => item.name.toLowerCase() === parent.toLowerCase());
    if (!parentItem) return NextResponse.json({ error: "Choose an existing parent category." }, { status: 400 });
    if (parentItem.parent) return NextResponse.json({ error: "Subcategories can only be one level deep." }, { status: 400 });
  }

  const item: TaxonomyItem = {
    name: parsed.data.name,
    slug: slugify(parsed.data.name),
    active: true,
    createdAt: new Date().toISOString(),
    order: parsed.data.order ?? list.length,
    parent,
    ...(parsed.data.image ? { image: parsed.data.image } : {}),
    ...(parsed.data.description ? { description: parsed.data.description } : {}),
  };
  list.push(item);
  await writeTaxonomy(taxonomy);
  await logActivity(admin.email, `Created ${parsed.data.kind}`, item.name);
  return NextResponse.json({ item, taxonomy });
}

const updateSchema = z.object({
  kind,
  name: z.string().trim().min(1),
  newName: z.string().trim().min(2).max(40).optional(),
  active: z.boolean().optional(),
  image: z.string().trim().max(600).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
  order: z.number().int().min(0).max(999).optional(),
  parent: z.string().trim().max(40).nullable().optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("categories");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });

  const taxonomy = await readTaxonomy();
  const key = parsed.data.kind === "category" ? "categories" : "collections";
  const list = taxonomy[key];
  const item = list.find(entry => entry.name.toLowerCase() === parsed.data.name.toLowerCase());
  if (!item) return NextResponse.json({ error: "That item no longer exists" }, { status: 404 });

  if (parsed.data.newName && parsed.data.newName !== item.name) {
    if (list.some(entry => entry !== item && entry.name.toLowerCase() === parsed.data.newName!.toLowerCase())) {
      return NextResponse.json({ error: `“${parsed.data.newName}” already exists` }, { status: 409 });
    }
    const oldName = item.name;
    item.name = parsed.data.newName;
    item.slug = slugify(parsed.data.newName);

    // A renamed parent keeps its children attached.
    for (const entry of list) {
      if (entry.parent && entry.parent.toLowerCase() === oldName.toLowerCase()) entry.parent = item.name;
    }

    const products = await catalog();
    await withLock("catalog.json", async () => {
      await writeJson(
        "catalog.json",
        products.map(product => {
          if (key === "categories") {
            const next = { ...product };
            if (product.category === oldName) next.category = item.name;
            if (product.subcategory === oldName) next.subcategory = item.name;
            return next;
          }
          const collections = product.collections?.length ? product.collections : [product.collection];
          return {
            ...product,
            collection: product.collection === oldName ? item.name : product.collection,
            collections: collections.map(entry => (entry === oldName ? item.name : entry)),
          };
        }),
      );
    });
  }

  if (typeof parsed.data.active === "boolean") item.active = parsed.data.active;
  if (parsed.data.image !== undefined) item.image = parsed.data.image || undefined;
  if (parsed.data.description !== undefined) item.description = parsed.data.description || undefined;
  if (parsed.data.order !== undefined) item.order = parsed.data.order;

  if (parsed.data.parent !== undefined && key === "categories") {
    const parent = parsed.data.parent?.trim() || null;
    if (parent) {
      if (parent.toLowerCase() === item.name.toLowerCase()) {
        return NextResponse.json({ error: "A category cannot be its own parent." }, { status: 400 });
      }
      const parentItem = list.find(entry => entry.name.toLowerCase() === parent.toLowerCase());
      if (!parentItem) return NextResponse.json({ error: "Choose an existing parent category." }, { status: 400 });
      if (parentItem.parent) return NextResponse.json({ error: "Subcategories can only be one level deep." }, { status: 400 });
      if (list.some(entry => entry.parent?.toLowerCase() === item.name.toLowerCase())) {
        return NextResponse.json(
          { error: "This category has subcategories. Move them up before making it a subcategory." },
          { status: 409 },
        );
      }
      item.parent = parentItem.name;
    } else {
      item.parent = null;
    }
  }

  await writeTaxonomy(taxonomy);
  await logActivity(admin.email, `Updated ${parsed.data.kind}`, item.name);
  return NextResponse.json({ item, taxonomy });
}

export async function DELETE(request: Request) {
  const admin = await requirePermission("categories");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const parsed = z.object({ kind, name: z.string().min(1) }).safeParse({ kind: searchParams.get("kind"), name: searchParams.get("name") });
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const taxonomy = await readTaxonomy();
  const key = parsed.data.kind === "category" ? "categories" : "collections";
  const item = taxonomy[key].find(entry => entry.name.toLowerCase() === parsed.data.name.toLowerCase());
  if (!item) return NextResponse.json({ error: "That item no longer exists" }, { status: 404 });

  if (key === "categories" && taxonomy.categories.some(entry => entry.parent?.toLowerCase() === item.name.toLowerCase())) {
    return NextResponse.json(
      { error: "This category has subcategories. Move or delete them first, or deactivate it instead." },
      { status: 409 },
    );
  }

  const products = await catalog();
  const inUse = countFor(products, item, parsed.data.kind);
  if (inUse > 0) {
    return NextResponse.json(
      { error: `${inUse} product${inUse === 1 ? " is" : "s are"} still using “${item.name}”. Move or delete them first, or deactivate it instead.` },
      { status: 409 },
    );
  }

  taxonomy[key] = taxonomy[key].filter(entry => entry !== item);
  await writeTaxonomy(taxonomy);
  await logActivity(admin.email, `Deleted ${parsed.data.kind}`, item.name);
  return NextResponse.json({ success: true, taxonomy });
}
