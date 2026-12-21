import { readJson, writeJson, slugify } from "@/lib/server-store";

export type TaxonomyItem = {
  name: string;
  slug: string;
  active: boolean;
  createdAt?: string;
  // Admin extras. All optional so existing taxonomy.json files keep working.
  image?: string;
  description?: string;
  // Sort position in navigation and in the admin list (lower first).
  order?: number;
  // Name of the parent category when this item is a subcategory.
  parent?: string | null;
};
export type Taxonomy = { categories: TaxonomyItem[]; collections: TaxonomyItem[] };

export const defaultTaxonomy: Taxonomy = {
  categories: ["Tote Bags", "Sling Bags", "Handbags", "Shoulder Bags", "Clutches", "Wallets"].map((name, i) => ({ name, slug: slugify(name), active: true, createdAt: new Date(2026, 0, i + 1).toISOString() })),
  collections: ["Entry", "Signature", "Premium"].map((name, i) => ({ name, slug: slugify(name), active: true, createdAt: new Date(2026, 0, i + 1).toISOString() })),
};

export async function readTaxonomy(): Promise<Taxonomy> {
  const stored = await readJson<Taxonomy | null>("taxonomy.json", null);
  if (!stored || !Array.isArray(stored.categories) || !Array.isArray(stored.collections)) {
    await writeJson("taxonomy.json", defaultTaxonomy);
    return defaultTaxonomy;
  }
  return stored;
}

export async function writeTaxonomy(taxonomy: Taxonomy): Promise<void> {
  await writeJson("taxonomy.json", taxonomy);
}
