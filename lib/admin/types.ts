// Shared domain types for the admin panel. Everything here is persisted in the
// data/ JSON store through lib/admin/store.ts and must stay out of client-only
// modules so API routes and server pages can import it safely.

import type { SaleBanner } from "@/lib/sale-banner";

export type AdminRole = "OWNER" | "MANAGER" | "SUPPORT";

export type Permission =
  | "dashboard"
  | "products"
  | "categories"
  | "sellers"
  | "orders"
  | "customers"
  | "content"
  | "marketing"
  | "support"
  | "finance"
  | "settings"
  | "search";

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  OWNER: ["dashboard", "products", "categories", "sellers", "orders", "customers", "content", "marketing", "support", "finance", "settings", "search"],
  MANAGER: ["dashboard", "products", "categories", "sellers", "orders", "customers", "content", "marketing", "support", "search"],
  SUPPORT: ["dashboard", "orders", "customers", "support"],
};

export const ROLE_LABELS: Record<AdminRole, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  SUPPORT: "Support",
};

// A user record without an explicit adminRole is an older admin created before
// roles existed; treating it as OWNER keeps that account working.
export function roleOf(role: AdminRole | undefined | null): AdminRole {
  return role === "MANAGER" || role === "SUPPORT" ? role : "OWNER";
}

export function hasPermission(role: AdminRole | undefined | null, permission: Permission): boolean {
  return ROLE_PERMISSIONS[roleOf(role)].includes(permission);
}

export type SellerStatus = "PENDING" | "ACTIVE" | "REJECTED" | "SUSPENDED";

export type Seller = {
  id: string;
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  gstin?: string;
  categories: string[];
  status: SellerStatus;
  commission: number;
  notes?: string;
  createdAt: string;
  reviewedAt?: string | null;
};

export type CouponType = "PERCENT" | "FLAT";

export type Coupon = {
  id: string;
  code: string;
  description: string;
  type: CouponType;
  value: number;
  minOrder: number;
  maxDiscount?: number | null;
  expiresAt: string;
  usageLimit: number;
  used: number;
  active: boolean;
  createdAt: string;
};

export type Banner = {
  id: string;
  title: string;
  subtitle: string;
  eyebrow?: string;
  image: string;
  href: string;
  active: boolean;
};

export type InstagramSettings = {
  title: string;
  handle: string;
  caption: string;
  images: string[];
};

// Homepage sale banner (rendered directly below the hero while active). The
// model, palette themes and generators live in lib/sale-banner.ts.
export type { SaleBanner, SaleBannerLayout, SaleBannerSource, SaleBannerTheme } from "@/lib/sale-banner";

export type SiteSettings = {
  announcement: string;
  // Brand logo (empty falls back to the ROUO wordmark).
  logo: string;
  banners: Banner[];
  sideBanners: Banner[];
  instagram: InstagramSettings;
  saleBanner: SaleBanner;
  about: string;
  contact: { email: string; phone: string; address: string; hours: string };
  footer: { tagline: string; instagram: string };
  payments: { gatewayEnabled: boolean; codEnabled: boolean; commissionPercent: number; refundWindowDays: number };
  imageSearch: { enabled: boolean; threshold: number; maxUploadMb: number; dailyLimit: number };
  // Product ids pinned to the homepage edit; the rest follow new/bestseller order.
  featured: number[];
  updatedAt: string;
};

export type ActivityEntry = {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
};

export type LoginEntry = {
  id: string;
  at: string;
  email: string;
  role: string;
  ok: boolean;
  ip: string;
};

export type SearchLog = {
  id: string;
  at: string;
  ok: boolean;
  matches: number;
  topScore: number;
  durationMs: number;
  code?: string;
};

export type RefundRecord = {
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
  amount: number;
  reason: string;
  note?: string;
  requestedAt: string;
  updatedAt: string;
};

export type ShipmentRecord = {
  carrier: string;
  trackingNumber: string;
  url?: string;
  updatedAt: string;
};
