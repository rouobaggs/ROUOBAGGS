import { promises as fs } from "node:fs";
import path from "node:path";
import { products as seedProducts, type Product } from "@/lib/catalog";

export type TaxonomyItem = { name: string; slug: string; active: boolean; count?: number };
export type Taxonomy = { categories: TaxonomyItem[]; collections: TaxonomyItem[] };

const defaultTaxonomy: Taxonomy = {
  categories: ["Tote Bags", "Sling Bags", "Handbags", "Shoulder Bags", "Clutches", "Wallets"].map(name => ({ name, slug: name.toLowerCase().replace(/\s+/g, "-"), active: true })),
  collections: ["Entry", "Signature", "Premium"].map(name => ({ name, slug: name.toLowerCase(), active: true })),
};

// Read-only server helpers used to server-render the storefront with live
// catalogue data. Writes still go through the API routes.
export async function getCatalogue(): Promise<Product[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(process.cwd(), "data", "catalog.json"), "utf8"));
    if (Array.isArray(parsed) && parsed.length) return parsed as Product[];
  } catch {}
  return seedProducts;
}

export async function getTaxonomy(): Promise<Taxonomy> {
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(process.cwd(), "data", "taxonomy.json"), "utf8"));
    if (Array.isArray(parsed?.categories) && Array.isArray(parsed?.collections)) return parsed as Taxonomy;
  } catch {}
  return defaultTaxonomy;
}
