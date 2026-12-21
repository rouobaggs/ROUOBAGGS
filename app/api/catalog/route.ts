import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { products as seedProducts, type Product } from "@/lib/catalog";
import { countCategory, countCollection, filterProducts, uniqueProducts } from "@/lib/filter-products";
import { requireAdmin } from "@/lib/auth";

export const runtime = "nodejs";

const dataFile = path.join(process.cwd(), "data", "catalog.json");

async function readProducts(): Promise<Product[]> {
  try {
    const raw = await fs.readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return uniqueProducts(parsed);
  } catch {}
  await fs.writeFile(dataFile, JSON.stringify(seedProducts, null, 2), "utf8");
  return uniqueProducts(seedProducts);
}

async function writeProducts(products: Product[]) {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  await fs.writeFile(dataFile, JSON.stringify(uniqueProducts(products), null, 2), "utf8");
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") || "";
  const collection = searchParams.get("collection") || "";
  const colour = searchParams.get("colour") || searchParams.get("color") || "";
  const material = searchParams.get("material") || "";
  const size = searchParams.get("size") || "";
  const minDiscount = Number(searchParams.get("discount") || 0);
  const newOnly = searchParams.get("new") === "true";
  const bestOnly = searchParams.get("bestseller") === "true";
  const min = searchParams.get("min") ? Number(searchParams.get("min")) : 0;
  const max = searchParams.get("max") ? Number(searchParams.get("max")) : Number.MAX_SAFE_INTEGER;
  const availabilityParam = searchParams.get("availability");
  const availability = availabilityParam === "in-stock" ? "In Stock" : availabilityParam === "out-of-stock" ? "Out of Stock" : "";
  const query = searchParams.get("q")?.trim().toLowerCase();
  const sort = searchParams.get("sort");
  const allProducts = await readProducts();
  let result = filterProducts(allProducts, { category, collection, colour, minPrice: min, maxPrice: max, availability, material, size, minDiscount, onlyNew: newOnly, onlyBest: bestOnly });
  if (query) {
    result = result.filter(p => [p.name,p.category,p.collection,...(p.collections||[]),...p.colors,p.sku,p.material].join(" ").toLowerCase().includes(query));
  }
  if (sort === "low") result.sort((a,b)=>a.price-b.price);
  if (sort === "high") result.sort((a,b)=>b.price-a.price);
  if (sort === "discount") result.sort((a,b)=>Math.round(((b.mrp-b.price)/b.mrp)*100)-Math.round(((a.mrp-a.price)/a.mrp)*100));
  if (sort === "bestselling") result.sort((a,b)=>Number(b.bestseller)-Number(a.bestseller));
  if (sort === "rating") result.sort((a,b)=>(b.rating||0)-(a.rating||0));
  if (sort === "oldest") result.sort((a,b)=>a.id-b.id);
  if (sort === "newest") result.sort((a,b)=>b.id-a.id);
  const categoryCounts = Object.fromEntries([...new Set(allProducts.map(p => p.category))].map(name => [name, countCategory(allProducts, name)]));
  const collectionCounts = Object.fromEntries([...new Set(allProducts.flatMap(p => p.collections?.length ? p.collections : [p.collection]))].map(name => [name, countCollection(allProducts, name)]));
  return NextResponse.json({ products: result, counts: collectionCounts, categoryCounts, total: result.length });
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const product = await request.json() as Product;
  if (!product.name?.trim() || !product.category || !product.collection || !product.slug?.trim() || !product.sku?.trim() || !Number.isFinite(product.mrp) || product.mrp <= 0 || !Number.isFinite(product.price) || product.price < 0 || !Number.isInteger(product.stock) || product.stock < 0 || product.price > product.mrp) return NextResponse.json({ error: "Enter a name, SKU, category, collection and valid prices and stock" }, { status: 400 });
  const images = [...new Set([...(Array.isArray(product.images) ? product.images : []), product.image].filter((src): src is string => typeof src === "string" && src.trim().length > 0))].slice(0, 10);
  const variants = (Array.isArray(product.variants) ? product.variants : []).filter(v => v && typeof v.colour === "string" && v.colour.trim()).slice(0, 20).map(v => ({
    colour: v.colour.trim(),
    sku: typeof v.sku === "string" ? v.sku.trim().slice(0, 40) : "",
    stock: Number.isFinite(v.stock) ? Math.max(0, Math.floor(v.stock)) : 0,
    ...(v.image?.trim() ? { image: v.image.trim() } : {}),
  }));
  const products = await readProducts();
  const normalized: Product = {
    ...product,
    collections: product.collections?.length ? product.collections : [product.collection],
    image: images[0] || product.image,
    images,
    variants,
    available: product.stock > 0,
  };
  const index = products.findIndex(p => p.id === normalized.id);
  if (index >= 0) products[index] = normalized;
  else products.unshift(normalized);
  await writeProducts(products);
  return NextResponse.json({ product: normalized });
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Product id required" }, { status: 400 });
  const products = await readProducts();
  await writeProducts(products.filter(p => p.id !== id));
  return NextResponse.json({ success: true });
}
