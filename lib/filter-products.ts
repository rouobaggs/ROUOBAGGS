import type { Product } from "./catalog";

// One source of truth for catalogue filtering. The storefront, the counts shown
// in navigation/filters and the /api/catalog endpoint all call these helpers, so
// a number can never disagree with the products it opens.

export type CatalogueFilters = {
  category?: string;
  collection?: string;
  colour?: string;
  minPrice?: number;
  maxPrice?: number;
  availability?: "" | "In Stock" | "Out of Stock";
  material?: string;
  size?: string;
  minDiscount?: number;
  onlyNew?: boolean;
  onlyBest?: boolean;
  saleOnly?: boolean;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const discountPercent = (p: Product) =>
  p.mrp > 0 ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;

export const collectionsOf = (p: Product) =>
  p.collections?.length ? p.collections : [p.collection];

export const inCategory = (p: Product, name: string) => same(p.category, name);

export const inCollection = (p: Product, name: string) =>
  collectionsOf(p).some(entry => same(entry, name));

export const hasColour = (p: Product, colour: string) =>
  p.colors.some(entry => same(entry, colour));

// Duplicate ids can otherwise inflate counts when data is edited by hand.
export function uniqueProducts(products: Product[]): Product[] {
  const seen = new Set<string>();
  const list: Product[] = [];
  for (const product of products) {
    const key = String(product.id);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(product);
  }
  return list;
}

export function countWhere(products: Product[], predicate: (p: Product) => boolean): number {
  return visibleProducts(products).filter(predicate).length;
}

// Products the storefront may show. A deactivated product stays in the admin
// catalogue and can be restored, but it disappears from navigation, filters,
// search and the public catalogue API.
export function visibleProducts(products: Product[]): Product[] {
  return uniqueProducts(products).filter(product => product.active !== false);
}

export function countCategory(products: Product[], name: string): number {
  return countWhere(products, p => inCategory(p, name));
}

export function countCollection(products: Product[], name: string): number {
  return countWhere(products, p => inCollection(p, name));
}

export function filterProducts(products: Product[], filters: CatalogueFilters): Product[] {
  const {
    category = "",
    collection = "",
    colour = "",
    minPrice = 0,
    maxPrice = Number.MAX_SAFE_INTEGER,
    availability = "",
    material = "",
    size = "",
    minDiscount = 0,
    onlyNew = false,
    onlyBest = false,
    saleOnly = false,
  } = filters;

  return visibleProducts(products)
    .filter(p => !category || inCategory(p, category))
    .filter(p => !collection || inCollection(p, collection))
    .filter(p => !colour || hasColour(p, colour))
    .filter(p => p.price >= minPrice && p.price <= maxPrice)
    .filter(p => !availability || (availability === "In Stock" ? p.stock > 0 : p.stock === 0))
    .filter(p => !material || p.material === material)
    .filter(p => !size || p.size === size)
    .filter(p => discountPercent(p) >= minDiscount)
    .filter(p => !onlyNew || Boolean(p.newArrival))
    .filter(p => !onlyBest || Boolean(p.bestseller))
    .filter(p => !saleOnly || discountPercent(p) > 20);
}

// Colour is single-select: choosing a colour replaces the previous one, and
// choosing the active colour again clears it.
export function toggleColour(current: string, next: string): string {
  if (!next) return "";
  return current && same(current, next) ? "" : next;
}
