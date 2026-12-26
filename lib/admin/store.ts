import { randomBytes } from "node:crypto";
import { readJson, withLock, writeJson } from "@/lib/server-store";
import { DEFAULT_SALE_BANNER, normalizeSaleBanner } from "@/lib/sale-banner";
import type {
  ActivityEntry,
  Coupon,
  LoginEntry,
  SearchLog,
  Seller,
  SiteSettings,
} from "@/lib/admin/types";

export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString("hex").toUpperCase()}`;

export const DEFAULT_SETTINGS: SiteSettings = {
  announcement: "COMPLIMENTARY SHIPPING ON ORDERS ABOVE ₹2,500 · EASY 7-DAY RETURNS",
  logo: "",
  sideBanners: [],
  instagram: {
    title: "The ROUO edit",
    handle: "@rouo",
    caption: "Styling notes, new arrivals and everyday inspiration.",
    images: [],
  },
  banners: [
    {
      id: "BNR-HERO",
      title: "Carry your style.",
      subtitle: "Modern silhouettes, thoughtfully crafted for every beautiful chapter.",
      image: "",
      href: "/shop",
      active: true,
    },
  ],
  saleBanner: DEFAULT_SALE_BANNER,
  about:
    "ROUO creates modern handbags with considered shapes, expressive details and everyday ease. Our collections are designed to become part of your personal story.",
  contact: {
    email: "hello@rouo.com",
    phone: "",
    address: "",
    hours: "Monday to Saturday, 10am – 6pm IST",
  },
  footer: {
    tagline: "Thoughtfully designed handbags for your everyday stories.",
    instagram: "https://instagram.com",
  },
  payments: { gatewayEnabled: true, codEnabled: false, commissionPercent: 2, refundWindowDays: 7 },
  imageSearch: { enabled: true, threshold: 0.5, maxUploadMb: 8, dailyLimit: 500 },
  featured: [],
  updatedAt: "",
};

export async function readSettings(): Promise<SiteSettings> {
  const stored = await readJson<Partial<SiteSettings> | null>("settings.json", null);
  if (!stored) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    logo: typeof stored.logo === "string" ? stored.logo : "",
    banners: Array.isArray(stored.banners) && stored.banners.length ? stored.banners : DEFAULT_SETTINGS.banners,
    sideBanners: Array.isArray(stored.sideBanners) ? stored.sideBanners : [],
    instagram: {
      ...DEFAULT_SETTINGS.instagram,
      ...(stored.instagram && typeof stored.instagram === "object" ? stored.instagram : {}),
      images: Array.isArray(stored.instagram?.images) ? stored.instagram.images.filter(Boolean) : [],
    },
    // Missing in older settings files: starts hidden until an admin publishes it.
    saleBanner: normalizeSaleBanner(stored.saleBanner || DEFAULT_SALE_BANNER),
    contact: { ...DEFAULT_SETTINGS.contact, ...(stored.contact || {}) },
    footer: { ...DEFAULT_SETTINGS.footer, ...(stored.footer || {}) },
    payments: { ...DEFAULT_SETTINGS.payments, ...(stored.payments || {}) },
    imageSearch: { ...DEFAULT_SETTINGS.imageSearch, ...(stored.imageSearch || {}) },
    featured: Array.isArray(stored.featured) ? stored.featured.map(Number).filter(Number.isFinite) : [],
  };
}

export async function writeSettings(next: SiteSettings): Promise<SiteSettings> {
  const settings: SiteSettings = { ...next, updatedAt: new Date().toISOString() };
  await writeJson("settings.json", settings);
  return settings;
}

export const readSellers = () => readJson<Seller[]>("sellers.json", []);
export const writeSellers = (sellers: Seller[]) => writeJson("sellers.json", sellers);

export const readCoupons = () => readJson<Coupon[]>("coupons.json", []);
export const writeCoupons = (coupons: Coupon[]) => writeJson("coupons.json", coupons);

export async function logActivity(actor: string, action: string, target: string): Promise<void> {
  await withLock("activity.json", async () => {
    const entries = await readJson<ActivityEntry[]>("activity.json", []);
    entries.unshift({ id: uid("ACT"), at: new Date().toISOString(), actor, action, target });
    await writeJson("activity.json", entries.slice(0, 500));
  });
}

export const readActivity = () => readJson<ActivityEntry[]>("activity.json", []);

export async function logLogin(entry: Omit<LoginEntry, "id" | "at">): Promise<void> {
  await withLock("logins.json", async () => {
    const entries = await readJson<LoginEntry[]>("logins.json", []);
    entries.unshift({ ...entry, id: uid("LOG"), at: new Date().toISOString() });
    await writeJson("logins.json", entries.slice(0, 500));
  });
}

export const readLogins = () => readJson<LoginEntry[]>("logins.json", []);

export async function appendSearchLog(entry: Omit<SearchLog, "id" | "at">): Promise<void> {
  await withLock("search-logs.json", async () => {
    const entries = await readJson<SearchLog[]>("search-logs.json", []);
    entries.unshift({ ...entry, id: uid("SRCH"), at: new Date().toISOString() });
    await writeJson("search-logs.json", entries.slice(0, 1000));
  });
}

export const readSearchLogs = () => readJson<SearchLog[]>("search-logs.json", []);

// Coupon maths used by both the cart preview and the server-side order total, so
// the amount a customer sees is the amount the order is created with.
export function couponEligibility(coupon: Coupon | undefined, subtotal: number): { discount: number; error?: string } {
  if (!coupon) return { discount: 0, error: "That coupon code is not valid." };
  if (!coupon.active) return { discount: 0, error: "That coupon is no longer active." };
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return { discount: 0, error: "That coupon has expired." };
  }
  if (coupon.usageLimit > 0 && coupon.used >= coupon.usageLimit) {
    return { discount: 0, error: "That coupon has reached its usage limit." };
  }
  if (subtotal < coupon.minOrder) {
    return { discount: 0, error: `Add ₹${(coupon.minOrder - subtotal).toLocaleString("en-IN")} more to use this coupon.` };
  }
  const raw = coupon.type === "PERCENT" ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  const capped = coupon.maxDiscount ? Math.min(raw, coupon.maxDiscount) : raw;
  return { discount: Math.max(0, Math.min(capped, subtotal)) };
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}
