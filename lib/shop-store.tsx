"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { products as seedProducts, categories as baseCategories, collections as baseCollections, type Product } from "@/lib/catalog";
import { defaultFounder, type Founder } from "@/lib/founder";
import { DEFAULT_SALE_BANNER, type SaleBanner } from "@/lib/sale-banner";

export type { Founder };
export { defaultFounder };
export type TaxonomyItem = { name: string; slug: string; active: boolean; count?: number; image?: string };
export type Taxonomy = { categories: TaxonomyItem[]; collections: TaxonomyItem[] };

// Storefront-safe slice of the admin settings. Payment credentials and
// commission are deliberately excluded.
export type StorefrontBanner = {
  id: string;
  title: string;
  subtitle: string;
  eyebrow?: string;
  image: string;
  href: string;
  active: boolean;
};

export type StorefrontInstagram = {
  title: string;
  handle: string;
  caption: string;
  images: string[];
};

export type StorefrontSettings = {
  announcement: string;
  logo?: string;
  banners: StorefrontBanner[];
  sideBanners?: StorefrontBanner[];
  instagram?: StorefrontInstagram;
  saleBanner?: SaleBanner;
  about: string;
  contact: { email: string; phone: string; address: string; hours: string };
  footer: { tagline: string; instagram: string };
  featured: number[];
};

export const defaultStorefrontSettings: StorefrontSettings = {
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
  saleBanner: { ...DEFAULT_SALE_BANNER },
  about:
    "ROUO creates modern handbags with considered shapes, expressive details and everyday ease. Our collections are designed to become part of your personal story.",
  contact: { email: "hello@rouo.com", phone: "", address: "", hours: "Monday to Saturday, 10am – 6pm IST" },
  footer: { tagline: "Thoughtfully designed handbags for your everyday stories.", instagram: "https://instagram.com" },
  featured: [],
};
const defaultTaxonomy: Taxonomy = {
  categories: baseCategories.map(name => ({ name, slug: name.toLowerCase().replace(/\s+/g, "-"), active: true })),
  collections: baseCollections.map(name => ({ name, slug: name.toLowerCase(), active: true })),
};
export const activeNames = (items: TaxonomyItem[]) => items.filter(item => item.active).map(item => item.name);
// Active taxonomy names first, then any legacy product values that are not
// defined in the taxonomy at all. Deactivated titles therefore disappear from
// storefront navigation and filters without deleting the products.
export function taxonomyNames(items: TaxonomyItem[], used: string[]): string[] {
  const known = new Set(items.map(item => item.name));
  return [...new Set([...items.filter(item => item.active).map(item => item.name), ...used.filter(name => !known.has(name))])];
}
export type CartItem = { productId: number; quantity: number; colour: string };
export type Account = { name: string; email: string; role: "CUSTOMER" | "ADMIN" };

type Store = {
  products: Product[];
  catalogLoaded: boolean;
  // True once the browser has read the saved cart/wishlist from localStorage.
  // Pages such as /cart wait for this before choosing between skeleton, rows
  // and the empty state, so the empty state never flashes for a full bag.
  hydrated: boolean;
  founder: Founder;
  setFounder: (f: Founder) => Promise<void>;
  settings: StorefrontSettings;
  taxonomy: Taxonomy;
  setTaxonomy: (t: Taxonomy) => void;
  refreshTaxonomy: () => Promise<void>;
  refreshProducts: () => Promise<void>;
  cart: CartItem[];
  wishlist: number[];
  account: Account | null;
  setProducts: (products: Product[]) => void;
  addToCart: (productId: number, colour?: string, quantity?: number) => void;
  updateCartQuantity: (productId: number, colour: string, quantity: number) => void;
  removeFromCart: (productId: number, colour: string) => void;
  toggleWishlist: (productId: number) => void;
  moveWishlistToCart: (productId: number) => void;
  logout: () => Promise<void>;
  notify: (message: string) => void;
};

type Toast = { id: number; message: string };

const StoreContext = createContext<Store | null>(null);

export function ShopStoreProvider({ children, initialProducts, initialTaxonomy, initialFounder, initialSettings }: { children: React.ReactNode; initialProducts?: Product[]; initialTaxonomy?: Taxonomy; initialFounder?: Founder; initialSettings?: StorefrontSettings }) {
  const [products, setProductsState] = useState<Product[]>(initialProducts?.length ? initialProducts : seedProducts);
  const [catalogLoaded, setCatalogLoaded] = useState(Boolean(initialProducts?.length));
  const [hydrated, setHydrated] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<number[]>([]);
  // The root layout already embeds the catalogue and taxonomy in the page, so
  // the browser only refetches them when a page mounts without that seed data.
  const seedRef = useRef({
    products: Boolean(initialProducts?.length),
    taxonomy: Boolean(initialTaxonomy?.categories?.length),
  });
  const [account, setAccount] = useState<Account | null>(null);
  const [settings] = useState<StorefrontSettings>(initialSettings || defaultStorefrontSettings);
  const [founder, setFounderState] = useState<Founder>(initialFounder || defaultFounder);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(initialTaxonomy?.categories?.length ? initialTaxonomy : defaultTaxonomy);
  // Founder copy lives on the server so every visitor sees the same section.
  const setFounder = async (f: Founder) => {
    setFounderState(f);
    try {
      const res = await fetch("/api/founder", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      if (res.ok) { const data = await res.json(); if (data.founder) setFounderState(data.founder); }
    } catch {}
  };
  const refreshTaxonomy = async () => {
    try { const res = await fetch("/api/taxonomy", { cache: "no-store" }); if (res.ok) setTaxonomy(await res.json()); } catch {}
  };
  const refreshProducts = async () => {
    try { const res = await fetch("/api/catalog", { cache: "no-store" }); if (res.ok) { const data = await res.json(); if (Array.isArray(data.products)) setProductsState(data.products); } } catch {}
  };
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem("rouo_cart");
      const savedWishlist = localStorage.getItem("rouo_wishlist");
      // Old versions stored a plaintext "account" and "users" list here. They
      // are removed; identity now comes from the server session cookie.
      localStorage.removeItem("rouo_account");
      localStorage.removeItem("rouo_users");
      localStorage.removeItem("rouo_founder");
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) setCart(parsed);
      }
      if (savedWishlist) {
        const parsed = JSON.parse(savedWishlist);
        if (Array.isArray(parsed)) setWishlist(parsed);
      }
    } catch {}
    setHydrated(true);

    // Skip the blocking catalogue/taxonomy round trips when the server already
    // rendered them into the layout; only pages without seed data fetch here.
    if (!seedRef.current.products) {
      fetch("/api/catalog")
        .then(r => (r.ok ? r.json() : null))
        .then(data => { if (Array.isArray(data?.products)) setProductsState(data.products); })
        .catch(() => {})
        .finally(() => setCatalogLoaded(true));
    }
    if (!seedRef.current.taxonomy) {
      fetch("/api/taxonomy", { cache: "no-store" })
        .then(r => (r.ok ? r.json() : null))
        .then(data => { if (data?.categories?.length) setTaxonomy(data); })
        .catch(() => {});
    }
    fetch("/api/auth/me", { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then(data => { setAccount(data?.user ? { name: data.user.name, email: data.user.email, role: data.user.role } : null); })
      .catch(() => {});
  }, []);

  // Persist only after hydration, so the first render never overwrites the
  // saved bag with an empty list before it has been read back.
  useEffect(() => {
    if (hydrated) localStorage.setItem("rouo_cart", JSON.stringify(cart));
  }, [cart, hydrated]);
  useEffect(() => {
    if (hydrated) localStorage.setItem("rouo_wishlist", JSON.stringify(wishlist));
  }, [wishlist, hydrated]);

  // Catalogue removals go through the authenticated admin DELETE endpoint.
  // This setter only updates local state after a successful API write.
  const setProducts = (next: Product[]) => setProductsState(next);

  // Lightweight toasts for bag / wishlist feedback.
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const notify = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts(current => [...current.slice(-2), { id, message }]);
    window.setTimeout(() => setToasts(current => current.filter(toast => toast.id !== id)), 2600);
  }, []);

  const addToCart = (productId: number, colour = "", quantity = 1) => {
    setCart(current => {
      const selected = current.find(item => item.productId === productId && item.colour === colour);
      if (selected) return current.map(item => item.productId === productId && item.colour === colour ? { ...item, quantity: item.quantity + quantity } : item);
      return [...current, { productId, colour, quantity }];
    });
    const product = products.find(entry => entry.id === productId);
    notify(product ? `${product.name} added to your bag` : "Added to your bag");
  };

  const updateCartQuantity = (productId: number, colour: string, quantity: number) => {
    setCart(current => quantity <= 0 ? current.filter(item => !(item.productId === productId && item.colour === colour)) : current.map(item => item.productId === productId && item.colour === colour ? { ...item, quantity } : item));
  };

  const removeFromCart = (productId: number, colour: string) => setCart(current => current.filter(item => !(item.productId === productId && item.colour === colour)));

  const toggleWishlist = (productId: number) => {
    const wasSaved = wishlist.includes(productId);
    setWishlist(current => current.includes(productId) ? current.filter(id => id !== productId) : [...current, productId]);
    notify(wasSaved ? "Removed from wishlist" : "Saved to your wishlist");
  };
  const moveWishlistToCart = (productId: number) => {
    const product = products.find(p => p.id === productId);
    if (product) addToCart(productId, product.colors[0] || "", 1);
  };

  const logout = async () => {    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    setAccount(null);
  };

  const value = useMemo(() => ({ products, catalogLoaded, hydrated, founder, setFounder, settings, taxonomy, setTaxonomy, refreshTaxonomy, refreshProducts, cart, wishlist, account, setProducts, addToCart, updateCartQuantity, removeFromCart, toggleWishlist, moveWishlistToCart, logout, notify }), [products, catalogLoaded, hydrated, founder, settings, taxonomy, cart, wishlist, account, notify]);
  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map(toast => (
          <div className="toast" key={toast.id}>{toast.message}</div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

export function useShopStore() {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useShopStore must be used inside ShopStoreProvider");
  return context;
}
