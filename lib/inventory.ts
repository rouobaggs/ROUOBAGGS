import { promises as fs } from "node:fs";
import path from "node:path";
import type { Product } from "@/lib/catalog";

const catalogFile = () => path.join(process.cwd(), "data", "catalog.json");

export async function readCatalogSafe(): Promise<Product[]> {
  try { const parsed = JSON.parse(await fs.readFile(catalogFile(), "utf8")); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

export function variantFor(product: Product, colour?: string) {
  if (!colour) return undefined;
  return product.variants?.find(v => v.colour.toLowerCase() === colour.toLowerCase());
}

// Available units for a specific colour: the variant's own stock when the
// product defines variants, otherwise the product-level stock.
export function availableStock(product: Product, colour?: string): number {
  const variant = variantFor(product, colour);
  return variant ? variant.stock : product.stock;
}

// Called once when a payment is confirmed. Decrements both the product total
// and the matching colour variant. Guarded by the caller's paid-status check.
export async function decrementStock(items: { productId: number; quantity: number; colour?: string }[]): Promise<void> {
  if (!items.length) return;
  const products = await readCatalogSafe();
  if (!products.length) return;
  for (const item of items) {
    const product = products.find(p => p.id === item.productId);
    if (!product) continue;
    const quantity = Math.max(0, Math.floor(Number(item.quantity) || 0));
    product.stock = Math.max(0, product.stock - quantity);
    const variant = variantFor(product, item.colour);
    if (variant) variant.stock = Math.max(0, variant.stock - quantity);
    product.available = product.stock > 0;
  }
  await fs.writeFile(catalogFile(), JSON.stringify(products, null, 2), "utf8");
}
