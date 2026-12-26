"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { discount, money, type Product } from "@/lib/catalog";
import { useShopStore, activeNames, taxonomyNames, type Founder } from "@/lib/shop-store";
import {
  countCategory,
  countCollection,
  filterProducts,
  hasColour,
  inCategory,
  inCollection,
  toggleColour,
  uniqueProducts,
} from "@/lib/filter-products";
import { safeSaleHref, saleThemeVars, type SaleBanner } from "@/lib/sale-banner";

/* ------------------------------------------------------------------ */
/* Icons (inline SVG, stroke follows currentColor)                     */
/* ------------------------------------------------------------------ */

const ICON_PATHS: Record<string, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.6 4.6" />
    </>
  ),
  heart: <path d="M12 20.2s-7.2-4.4-7.2-9.5A4 4 0 0 1 12 7.9a4 4 0 0 1 7.2 2.8c0 5.1-7.2 9.5-7.2 9.5Z" />,
  bag: (
    <>
      <path d="M5.4 8.4h13.2L19.7 20H4.3L5.4 8.4Z" />
      <path d="M9 8.4V7a3 3 0 0 1 6 0v1.4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.4" r="3.6" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrow: <path d="M4 12h15M13 6l6 6-6 6" />,
  arrowLeft: <path d="M20 12H5M11 6l-6 6 6 6" />,
  chevron: <path d="M6 9.5l6 6 6-6" />,
  camera: (
    <>
      <path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4v-10Z" />
      <circle cx="12" cy="13.2" r="3.2" />
    </>
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.8" />
      <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </>
  ),
  check: <path d="M4 12.5l5 5L20 6.5" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
};

function Icon({
  name,
  size = 18,
  filled = false,
  className,
}: {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 1.2 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_PATHS[name] || null}
    </svg>
  );
}

const COLOR_HEX: Record<string, string> = {
  Black: "#1c1a19",
  Brown: "#7a4a2b",
  Tan: "#c69a6d",
  Cream: "#f3ead9",
  Peach: "#f6c6a5",
  Blush: "#e8b4a0",
  Rose: "#d98a94",
  Red: "#a42833",
  Gold: "#c9a227",
  Ivory: "#f7f2e7",
  Pink: "#f2a7bb",
  Chestnut: "#6b3222",
  Espresso: "#3a241c",
  Ruby: "#7d1620",
  Sand: "#d8c3a5",
};
export const colorHex = (c: string) => COLOR_HEX[c] || "#b97767";

// Short, editorial notes shown under a category name in the carousel and the
// Categories mega panel. Categories without an entry fall back to a generic line.
const CATEGORY_TAGLINES: Record<string, string> = {
  "Tote Bags": "Roomy & refined",
  "Sling Bags": "Hands-free ease",
  Handbags: "Everyday icons",
  "Shoulder Bags": "Soft structure",
  Clutches: "Evening-ready",
  Wallets: "Small essentials",
};
const categoryTagline = (name: string) => CATEGORY_TAGLINES[name] || CATEGORY_TAGLINES[name.trim().replace(/\s+/g, " ")] || "";
const displayCategory = (name: string) => name.trim().replace(/\s+/g, " ");

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

export function Header() {
  const [open, setOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { cart, wishlist, products, taxonomy, settings, account } = useShopStore();
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const close = useCallback(() => {
    setOpen(false);
    setCatsOpen(false);
  }, []);
  const cols = activeNames(taxonomy.collections);
  const cats = activeNames(taxonomy.categories);
  const countFor = (name: string) => countCategory(products, name);
  const shopAllCount = uniqueProducts(products).length;

  // Close the Categories panel on outside click or Escape.
  useEffect(() => {
    if (!catsOpen && !open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (catsOpen && dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) setCatsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [catsOpen, open, close]);

  return (
    <>
      <div className="announcement">
        <span className="announcement-mark" aria-hidden="true">✦</span>
        <span className="announcement-text">{settings.announcement}</span>
        <span className="announcement-mark" aria-hidden="true">✦</span>
      </div>
      <header className="header">
        <button type="button" className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setOpen(true)}>
          <Icon name="menu" size={22} />
        </button>
        <Link href="/" className={settings.logo ? "brand brand-has-logo" : "brand"} onClick={close} aria-label="ROUO home">
          {settings.logo ? <img src={settings.logo} alt="ROUO" className="brand-logo" /> : "ROUO"}
        </Link>

        <nav className={open ? "nav open" : "nav"} aria-label="Main navigation">
          <button type="button" className="nav-close" onClick={close} aria-label="Close menu">
            <Icon name="close" size={20} />
          </button>
          <Link href="/" onClick={close}>
            Home
          </Link>
          <Link href="/shop" onClick={close}>
            Shop All
          </Link>
          <div className={catsOpen ? "nav-dropdown open" : "nav-dropdown"} ref={dropdownRef}>
            <button
              type="button"
              className="nav-drop-btn"
              aria-expanded={catsOpen}
              aria-haspopup="true"
              onClick={() => setCatsOpen(value => !value)}
            >
              Categories <Icon name="chevron" size={11} className="nav-caret" />
            </button>
            <div className="nav-panel" role="region" aria-label="Shop by category">
              <div className="mega-head">
                <p className="eyebrow">SHOP BY CATEGORY</p>
                <span>
                  {cats.length} categories · {shopAllCount} designs
                </span>
              </div>
              <div className="mega-grid">
                {cats.map(cat => {
                  const img =
                    taxonomy.categories.find(item => item.name === cat)?.image ||
                    products.find(product => inCategory(product, cat))?.image;
                  const count = countFor(cat);
                  const note = categoryTagline(cat);
                  return (
                    <Link
                      key={cat}
                      href={`/shop?category=${encodeURIComponent(cat)}`}
                      className="mega-item"
                      onClick={close}
                    >
                      <span className="mega-thumb" aria-hidden="true">
                        {img ? <img src={img} alt="" /> : <span>{displayCategory(cat).charAt(0).toUpperCase()}</span>}
                      </span>
                      <span className="mega-copy">
                        <strong>{displayCategory(cat)}</strong>
                        <small>
                          {count} {count === 1 ? "design" : "designs"}
                          {note ? ` · ${note}` : ""}
                        </small>
                      </span>
                      <Icon name="arrow" size={14} className="mega-arrow" />
                    </Link>
                  );
                })}
              </div>
              <div className="mega-foot">
                <div className="mega-foot-links">
                  <Link href="/shop" onClick={close}>
                    View all bags <Icon name="arrow" size={13} />
                  </Link>
                  <Link href="/shop?new=true" onClick={close}>
                    New arrivals
                  </Link>
                  <Link href="/shop?sale=true" onClick={close}>
                    Sale
                  </Link>
                </div>
                {cols.length > 0 && (
                  <div className="mega-foot-collections">
                    <span className="mega-foot-label">Collections</span>
                    {cols.map(c => (
                      <Link key={c} href={`/shop?collection=${encodeURIComponent(c)}`} onClick={close}>
                        {c}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          {/* Collections also live in the Categories panel, so the header stays
              roomy on narrower desktops where these links step aside. */}
          {cols.map(c => (
            <Link
              key={c}
              href={`/shop?collection=${encodeURIComponent(c)}`}
              onClick={close}
              className="nav-collection"
            >
              {c}
            </Link>
          ))}
          <Link href="/shop?new=true" onClick={close}>
            New Arrivals
          </Link>
          <Link href="/shop?sale=true" onClick={close} className="nav-sale">
            Sale
          </Link>
        </nav>

        <div className="header-actions">
          <Link href="/search" className="header-action header-action-search" aria-label="Search">
            <span className="header-action-icon">
              <Icon name="search" size={19} />
            </span>
            <span className="header-action-label">Search</span>
          </Link>
          <Link
            href="/wishlist"
            className="header-action"
            aria-label={wishlist.length ? `Wishlist, ${wishlist.length} saved` : "Wishlist"}
          >
            <span className="header-action-icon">
              <Icon name="heart" size={19} filled={wishlist.length > 0} />
              {wishlist.length > 0 && <b className="header-count">{wishlist.length > 99 ? "99+" : wishlist.length}</b>}
            </span>
            <span className="header-action-label">Wishlist</span>
          </Link>
          <Link href="/account" className="header-action" aria-label="Account">
            <span className="header-action-icon">
              <Icon name="user" size={19} />
              {account && <i className="header-dot" aria-hidden="true" />}
            </span>
            <span className="header-action-label">Account</span>
          </Link>
          <Link
            href="/cart"
            className="header-action header-action-cart"
            aria-label={`Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
          >
            <span className="header-action-icon">
              <Icon name="bag" size={19} />
              <b className="header-count">{cartCount > 99 ? "99+" : cartCount}</b>
            </span>
            <span className="header-action-label">Cart</span>
          </Link>
        </div>
      </header>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Footer                                                              */
/* ------------------------------------------------------------------ */

export function Footer() {
  const { settings, account } = useShopStore();
  return (
    <footer>
      <div className="footer-main">
        <div>
          <Link href="/" className={settings.logo ? "brand footer-brand brand-has-logo" : "brand footer-brand"} aria-label="ROUO home">
            {settings.logo ? <img src={settings.logo} alt="ROUO" className="brand-logo" /> : "ROUO"}
          </Link>
          <p>{settings.footer.tagline}</p>
        </div>
        <div>
          <h4>Discover</h4>
          <Link href="/about">About ROUO</Link>
          <Link href="/shop">Shop All</Link>
          <Link href="/shop?new=true">New Arrivals</Link>
          <Link href="/shop?sale=true">Sale</Link>
          <Link href="/tracking">Track Order</Link>
        </div>
        <div>
          <h4>Customer Care</h4>
          <Link href="/contact">Contact</Link>
          <Link href="/shipping-policy">Shipping Policy</Link>
          <Link href="/refund-policy">Returns &amp; Refund Policy</Link>
          <Link href="/privacy-policy">Privacy Policy</Link>
          <Link href="/terms-and-conditions">Terms &amp; Conditions</Link>
        </div>
        <div>
          <h4>Follow Us</h4>
          <a href={settings.footer.instagram || "https://instagram.com"} target="_blank" rel="noreferrer">
            <Icon name="instagram" size={16} /> Instagram
          </a>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 ROUO. All rights reserved.</span>
        <div>
          <Link href="/privacy-policy">Privacy</Link>
          <Link href="/terms-and-conditions">Terms</Link>
          <Link href="/refund-policy">Refunds</Link>
          {/* Staff sign in is intentionally quiet: no badge, no highlight. */}
          <Link href={account?.role === "ADMIN" ? "/admin" : "/login?portal=admin"} className="footer-staff">
            Staff
          </Link>
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* Product card                                                        */
/* ------------------------------------------------------------------ */

export function ProductCard({ product, revealDelay }: { product: Product; revealDelay?: number }) {
  const { wishlist, toggleWishlist, addToCart } = useShopStore();
  const saved = wishlist.includes(product.id);
  const out = product.stock <= 0;
  const off = discount(product);
  const hasFlags = Boolean(product.newArrival || product.bestseller);
  return (
    <article
      className="product-card"
      data-reveal={revealDelay === undefined ? undefined : ""}
      style={revealDelay === undefined ? undefined : ({ "--reveal-delay": `${revealDelay}ms` } as CSSProperties)}
    >
      <div className="product-image">
        <Link href={`/product/${product.slug}`} aria-label={product.name}>
          {product.image ? (
            <img src={product.image} alt={product.name} loading="lazy" />
          ) : (
            <span className="product-placeholder" aria-hidden="true">
              <span>ROUO</span>
            </span>
          )}
        </Link>
        {hasFlags && (
          <div className="product-badges">
            {product.newArrival && (
              <span className="pbadge pbadge-new">
                <i aria-hidden="true" />
                NEW
              </span>
            )}
            {product.bestseller && <span className="pbadge pbadge-best">BESTSELLER</span>}
          </div>
        )}
        {off > 0 && <span className="pbadge pbadge-sale">{off}% OFF</span>}
        <button
          type="button"
          className={saved ? "heart active" : "heart"}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={saved}
          onClick={event => {
            event.preventDefault();
            toggleWishlist(product.id);
          }}
        >
          <Icon name="heart" size={16} filled={saved} />
        </button>
      </div>
      <div className="product-info">
        <p className="product-category">
          {product.category} · {product.collection}
        </p>
        <Link href={`/product/${product.slug}`}>
          <h3>{product.name}</h3>
        </Link>
        {typeof product.rating === "number" && (
          <p className="rating">
            ★ {product.rating} <span>({product.ratingCount ?? 0})</span>
          </p>
        )}
        <div className="price">
          <strong>{money(product.price)}</strong>
          {product.mrp > product.price && <s>{money(product.mrp)}</s>}
        </div>
        <div className="swatches" aria-hidden="true">
          {product.colors.slice(0, 6).map(c => (
            <span key={c} title={c} style={{ background: colorHex(c) }} />
          ))}
        </div>
        <button
          type="button"
          className="card-add"
          disabled={out}
          onClick={() => addToCart(product.id, product.colors[0] || "")}
        >
          {out ? "Sold Out" : "Add to Cart"}
        </button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Founder                                                             */
/* ------------------------------------------------------------------ */

export function FounderSection({ founder }: { founder: Founder }) {
  return (
    <section className="section founder" data-reveal>
      <div className="founder-image">
        {founder.image ? (
          <img src={founder.image} alt={founder.name || "Founder"} loading="lazy" />
        ) : (
          <span className="founder-placeholder" aria-hidden="true">
            <span>ROUO</span>
          </span>
        )}
      </div>
      <div className="founder-copy">
        <p className="eyebrow">FOUNDER&apos;S NOTE</p>
        <h2>
          Designed with intention,
          <br />
          <em>worn with confidence.</em>
        </h2>
        <blockquote>“{founder.quote}”</blockquote>
        <p>
          — {founder.name || "Founder Name"}, {founder.designation || "Founder"}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Sale banner (rendered directly below the hero while active)         */
/* ------------------------------------------------------------------ */

export function SaleBannerStrip({ banner }: { banner?: SaleBanner }) {
  // Nothing renders when no sale is published, so the page closes up cleanly.
  if (!banner || !banner.active || !banner.title) return null;

  const layout = banner.layout || "editorial";
  const href = safeSaleHref(banner.ctaHref, "/shop?sale=true");
  const style = saleThemeVars(banner.theme) as CSSProperties;
  const ribbonText = `${banner.discount || banner.title}  ✦  ${banner.eyebrow || "ROUO"}  ✦  `;
  const external = /^https?:/i.test(href);

  return (
    <section
      className={`sale-banner sale-banner--${banner.theme} sale-banner--${layout}`}
      style={style}
      aria-label="Current sale"
    >
      {layout === "ticker" && (
        <div className="sale-banner-ribbon" aria-hidden="true">
          <div className="sale-banner-ribbon-track">
            {[0, 1, 2].map(index => (
              <span key={index}>{ribbonText}</span>
            ))}
          </div>
        </div>
      )}
      <div className="sale-banner-inner">
        {banner.discount && (
          <div className="sale-banner-discount">
            <span className="sale-banner-discount-main">{banner.discount}</span>
            <span className="sale-banner-discount-sub" aria-hidden="true">
              ✦
            </span>
          </div>
        )}
        <div className="sale-banner-copy">
          {layout !== "ticker" && banner.eyebrow && <p className="sale-banner-eyebrow">{banner.eyebrow}</p>}
          <h2 className="sale-banner-title">{banner.title}</h2>
          {banner.description && <p className="sale-banner-desc">{banner.description}</p>}
        </div>
        <div className="sale-banner-actions">
          {banner.couponCode && (
            <span className="sale-banner-coupon">
              Code <strong>{banner.couponCode}</strong>
            </span>
          )}
          {banner.ctaLabel && (
            <a
              className="sale-banner-cta"
              href={href}
              {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
            >
              {banner.ctaLabel}
              <Icon name="arrow" size={15} />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Shop by category — single-row auto-scrolling carousel               */
/* ------------------------------------------------------------------ */

const CAROUSEL_SPEED = 0.032; // pixels per millisecond (~32px / second)

function CategoryCarousel({
  cats,
  imageFor,
  countFor,
  total,
}: {
  cats: string[];
  imageFor: (name: string) => string | undefined;
  countFor: (name: string) => number;
  total: number;
}) {
  const n = cats.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const [canScroll, setCanScroll] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const drag = useRef({ active: false, pointerId: -1, startX: 0, startLeft: 0, moved: false });
  const dragCleanup = useRef<(() => void) | null>(null);
  // Mirrors `hoverPaused` for the animation loop. Only a real mouse hover pauses
  // the marquee: touch pointers fire enter/leave on tap and would freeze it forever.
  const pausedRef = useRef(false);
  const setPaused = useCallback((value: boolean) => {
    pausedRef.current = value;
    setHoverPaused(value);
  }, []);

  // Loop length = distance from the first card to its duplicate.
  const cycleLength = useCallback(() => {
    const track = trackRef.current;
    if (!track || n === 0 || track.children.length < n + 1) return 0;
    return (track.children[n] as HTMLElement).offsetLeft - (track.children[0] as HTMLElement).offsetLeft;
  }, [n]);

  const setOffset = useCallback(
    (value: number) => {
      const track = trackRef.current;
      if (!track) return;
      const cycle = cycleLength();
      const next = cycle > 0 ? ((value % cycle) + cycle) % cycle : 0;
      offsetRef.current = next;
      track.style.transform = `translate3d(${-next}px, 0, 0)`;
    },
    [cycleLength],
  );

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const cycle = cycleLength();
    const scrollable = cycle > track.clientWidth + 4;
    setCanScroll(scrollable);
    if (!scrollable) {
      offsetRef.current = 0;
      track.style.transform = "translate3d(0px, 0, 0)";
    } else if (offsetRef.current >= cycle) {
      setOffset(offsetRef.current);
    }
  }, [cycleLength, setOffset]);

  useEffect(() => {
    measure();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(track);
    Array.from(track.children).forEach(child => observer.observe(child));
    return () => observer.disconnect();
  }, [measure, n]);

  // Unmount safety: drop any window drag listeners left behind.
  useEffect(() => () => dragCleanup.current?.(), []);

  // Seamless auto-scroll. Pauses on hover, focus, touch, drag, hidden tab and
  // when the visitor prefers reduced motion.
  useEffect(() => {
    if (!canScroll) return;
    const track = trackRef.current;
    const root = rootRef.current;
    if (!track || !root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;

    let raf = 0;
    let last = 0;
    const tick = (time: number) => {
      raf = requestAnimationFrame(tick);
      if (drag.current.active || document.hidden || pausedRef.current) {
        last = time;
        return;
      }
      if (!last) {
        last = time;
        return;
      }
      // Clamp long frames so returning to the tab does not jump the track.
      const delta = Math.min(64, time - last);
      last = time;
      const children = track.children;
      if (children.length < n + 1) return;
      const cycle = (children[n] as HTMLElement).offsetLeft - (children[0] as HTMLElement).offsetLeft;
      if (cycle <= 0) return;
      let next = offsetRef.current + delta * CAROUSEL_SPEED;
      if (next >= cycle) next -= cycle;
      offsetRef.current = next;
      track.style.transform = `translate3d(${-next}px, 0, 0)`;
    };
    raf = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(raf);
  }, [canScroll, n]);

  const stepBy = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track || track.children.length < 2) return;
    const cycle = cycleLength();
    const cardStep = (track.children[1] as HTMLElement).offsetLeft - (track.children[0] as HTMLElement).offsetLeft;
    if (cycle <= 0 || cardStep <= 0) return;
    setOffset(offsetRef.current + direction * cardStep);
  };

  const endDrag = useCallback(() => {
    const wasMoved = drag.current.moved;
    drag.current.active = false;
    drag.current.moved = false;
    setDragging(false);
    if (!wasMoved) return;
    // Swallow the click that follows a drag so a card is never opened by accident.
    const root = rootRef.current;
    if (!root) return;
    const swallow = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    root.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => root.removeEventListener("click", swallow, true), 80);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!canScroll) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragCleanup.current?.();
    drag.current = { active: true, pointerId: event.pointerId, startX: event.clientX, startLeft: offsetRef.current, moved: false };
    setDragging(true);

    const onMove = (moveEvent: PointerEvent) => {
      if (!drag.current.active || moveEvent.pointerId !== drag.current.pointerId) return;
      const dx = moveEvent.clientX - drag.current.startX;
      if (!drag.current.moved && Math.abs(dx) > 6) drag.current.moved = true;
      if (drag.current.moved) setOffset(drag.current.startLeft - dx);
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== drag.current.pointerId) return;
      cleanup();
      endDrag();
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dragCleanup.current = null;
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Enough copies that the viewport is always filled after the seamless wrap.
  const copies = n ? Math.max(2, Math.ceil(18 / n)) : 0;
  const items = n ? Array.from({ length: copies }, () => cats).flat() : [];

  return (
    <div
      className={`cat-carousel${canScroll ? " is-scrollable" : ""}${dragging ? " is-dragging" : ""}${hoverPaused ? " is-paused" : ""}`}
      ref={rootRef}
      onPointerEnter={event => {
        if (event.pointerType === "mouse") setPaused(true);
      }}
      onPointerLeave={event => {
        if (event.pointerType === "mouse") setPaused(false);
      }}
    >
      <div className="section-heading row cat-carousel-heading">
        <div>
          <p className="eyebrow">FIND YOUR SIGNATURE</p>
          <h2>Shop by category</h2>
          <p className="section-sub">
            {total} designs across {n} categories
          </p>
        </div>
        <div className="cat-carousel-side">
          {canScroll && (
            <div className="cat-carousel-tools" role="group" aria-label="Carousel controls">
              <button type="button" className="cat-arrow" aria-label="Previous categories" onClick={() => stepBy(-1)}>
                <Icon name="arrowLeft" size={16} />
              </button>
              <button type="button" className="cat-arrow" aria-label="Next categories" onClick={() => stepBy(1)}>
                <Icon name="arrow" size={16} />
              </button>
            </div>
          )}
          <Link href="/shop" className="cat-view-all">
            View all bags <Icon name="arrow" size={14} />
          </Link>
        </div>
      </div>

      <div className="cat-carousel-viewport" onPointerDown={onPointerDown}>
        <div className="cat-carousel-track" ref={trackRef}>
          {items.map((cat, index) => {
            const duplicate = index >= n;
            const img = imageFor(cat);
            const count = countFor(cat);
            const note = categoryTagline(cat);
            return (
              <Link
                key={`${cat}-${index}`}
                href={`/shop?category=${encodeURIComponent(cat)}`}
                className={`category-card${img ? "" : " category-card-empty"}`}
                aria-hidden={duplicate ? true : undefined}
                tabIndex={duplicate ? -1 : undefined}
                draggable={false}
              >
                <span className="category-card-media">
                  {img ? (
                    <img src={img} alt="" loading="lazy" draggable={false} />
                  ) : (
                    <span className="category-placeholder" aria-hidden="true">
                      ROUO
                    </span>
                  )}
                  <span className="category-card-index" aria-hidden="true">
                    {String((index % Math.max(n, 1)) + 1).padStart(2, "0")}
                  </span>
                </span>
                <span className="category-card-foot">
                  <span className="category-card-text">
                    <strong>{displayCategory(cat)}</strong>
                    <small>
                      {count} {count === 1 ? "design" : "designs"}
                      {note ? ` · ${note}` : count === 0 ? " · Coming soon" : ""}
                    </small>
                  </span>
                  <span className="category-card-arrow" aria-hidden="true">
                    <Icon name="arrow" size={14} />
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Home page                                                           */
/* ------------------------------------------------------------------ */

const HERO_INTERVAL = 5000; // milliseconds each hero slide stays on screen

type HeroSlide = {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  image: string;
  href: string;
};

type EditorialTile = {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  image: string;
  href: string;
};

type InstagramData = { title?: string; handle?: string; caption?: string; images?: string[] };

function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const count = slides.length;
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const current = count ? active % count : 0;
  const progressRef = useRef<HTMLElement | null>(null);
  const elapsedRef = useRef(0);
  const startRef = useRef(0);
  const swipeRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const goTo = useCallback(
    (index: number) => {
      if (!count) return;
      elapsedRef.current = 0;
      startRef.current = typeof performance !== "undefined" ? performance.now() : 0;
      setActive(((index % count) + count) % count);
    },
    [count],
  );

  // Autoplay pauses on hover/focus and resumes from the same point. Reduced
  // motion visitors keep the manual controls without any automatic movement.
  useEffect(() => {
    if (count < 2 || paused) return;
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    startRef.current = performance.now() - elapsedRef.current;
    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      elapsedRef.current = elapsed;
      if (elapsed >= HERO_INTERVAL) {
        elapsedRef.current = 0;
        setActive(value => (value + 1) % count);
        return;
      }
      const fill = progressRef.current;
      if (fill) fill.style.width = `${Math.min(100, (elapsed / HERO_INTERVAL) * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [current, paused, count]);

  useEffect(() => {
    if (progressRef.current) progressRef.current.style.width = "0%";
  }, [current]);

  if (!count) return null;

  return (
    <section
      className={`hero hero-carousel${paused ? " is-paused" : ""}`}
      aria-roledescription="carousel"
      aria-label="ROUO featured collections"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onPointerDown={event => {
        if (event.pointerType === "mouse") return;
        swipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerUp={event => {
        const start = swipeRef.current;
        if (!start || start.id !== event.pointerId) return;
        swipeRef.current = null;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25) goTo(current + (dx < 0 ? 1 : -1));
      }}
      onPointerCancel={() => {
        swipeRef.current = null;
      }}
    >
      <div className="hero-slides">
        {slides.map((slide, index) => {
          const isActive = index === current;
          const words = (slide.title || "Carry your style.").replace(/[.\s]+$/, "").split(/\s+/);
          const last = words.pop() || "style";
          const first = words.join(" ");
          return (
            <article
              key={slide.id}
              className={`hero-slide${isActive ? " is-active" : ""}`}
              aria-hidden={isActive ? undefined : true}
            >
              <div className="hero-slide-media">
                {slide.image ? (
                  <img
                    src={slide.image}
                    alt={slide.title || "ROUO handbag"}
                    draggable={false}
                    loading={index === 0 ? "eager" : "lazy"}
                  />
                ) : (
                  <span className="hero-slide-fallback" aria-hidden="true">
                    ROUO
                  </span>
                )}
              </div>
              <div className="hero-slide-scrim" aria-hidden="true" />
              <div className="hero-slide-copy">
                <p className="eyebrow">{slide.eyebrow || (index === 0 ? "THE NEW COLLECTION" : "THE ROUO EDIT")}</p>
                {isActive ? (
                  <h1>
                    {first ? <span>{first}</span> : null}
                    {first ? " " : null}
                    <em>{last}</em>
                  </h1>
                ) : (
                  <p className="hero-title">
                    {first ? <span>{first}</span> : null}
                    {first ? " " : null}
                    <em>{last}</em>
                  </p>
                )}
                <p className="hero-slide-sub">
                  {slide.subtitle || "Modern silhouettes, thoughtfully crafted for every beautiful chapter."}
                </p>
                <Link href={slide.href || "/shop"} className="button hero-cta" tabIndex={isActive ? undefined : -1}>
                  Explore the collection <Icon name="arrow" size={16} />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {count > 1 ? (
        <>
          <button type="button" className="hero-arrow hero-arrow-prev" aria-label="Previous slide" onClick={() => goTo(current - 1)}>
            <Icon name="arrowLeft" size={20} />
          </button>
          <button type="button" className="hero-arrow hero-arrow-next" aria-label="Next slide" onClick={() => goTo(current + 1)}>
            <Icon name="arrow" size={20} />
          </button>
          <div className="hero-progress" role="tablist" aria-label="Choose a hero slide">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === current}
                aria-label={`Show slide ${index + 1}: ${slide.title}`}
                className={`hero-progress-bar${index === current ? " is-active" : ""}`}
                onClick={() => goTo(index)}
              >
                <i ref={index === current ? progressRef : undefined} />
              </button>
            ))}
          </div>
        </>
      ) : null}

      <span className="hero-caption" aria-hidden="true">
        ROUO · Handbags for every chapter
      </span>
    </section>
  );
}

function SideBanners({ items }: { items: EditorialTile[] }) {
  if (!items.length) return null;
  return (
    <section className="section home-side" aria-label="Featured edits">
      <div className="side-banners-grid" data-count={Math.min(items.length, 4)}>
        {items.slice(0, 4).map((item, index) => (
          <Link
            key={item.id}
            href={item.href || "/shop"}
            className="side-banner"
            data-reveal
            style={{ "--reveal-delay": `${index * 90}ms` } as CSSProperties}
          >
            {item.image ? (
              <img src={item.image} alt={item.title || "ROUO edit"} loading="lazy" />
            ) : (
              <span className="side-banner-fallback" aria-hidden="true">
                ROUO
              </span>
            )}
            <span className="side-banner-shade" aria-hidden="true" />
            <span className="side-banner-copy">
              <span className="side-banner-eyebrow">{item.eyebrow || "THE ROUO EDIT"}</span>
              <strong>{item.title || "The ROUO edit"}</strong>
              {item.subtitle ? <span className="side-banner-sub">{item.subtitle}</span> : null}
              <span className="side-banner-cta">
                Explore <Icon name="arrow" size={14} />
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function InstagramGallery({
  data,
  fallbackImages,
  href,
}: {
  data?: InstagramData;
  fallbackImages: string[];
  href: string;
}) {
  const uploaded = (data?.images || []).filter(Boolean);
  const fallback = fallbackImages.filter(src => src && !uploaded.includes(src));
  const pool = [...uploaded, ...fallback];
  if (!pool.length) return null;
  const tiles = Array.from({ length: Math.min(6, pool.length) }, (_, index) => pool[index]);
  const handle = data?.handle?.trim() || "@rouo";
  const title = data?.title?.trim() || "The ROUO edit";
  const caption = data?.caption?.trim() || "Styling notes, new arrivals and everyday inspiration.";
  const link = /^https?:\/\//i.test(href || "") ? href : "https://instagram.com";
  return (
    <section className="section instagram-section" aria-labelledby="instagram-title" data-reveal>
      <div className="instagram-head">
        <div>
          <p className="eyebrow">INSTAGRAM</p>
          <h2 id="instagram-title">{title}</h2>
          {caption ? <p className="instagram-caption">{caption}</p> : null}
        </div>
        <a className="instagram-follow" href={link} target="_blank" rel="noreferrer">
          <Icon name="instagram" size={16} /> Follow {handle}
        </a>
      </div>
      <div className="instagram-grid">
        {tiles.map((src, index) => (
          <a
            key={`${src}-${index}`}
            href={link}
            target="_blank"
            rel="noreferrer"
            className="instagram-tile"
            aria-label={`${handle} on Instagram — photo ${index + 1}`}
            data-reveal
            style={{ "--reveal-delay": `${index * 60}ms` } as CSSProperties}
          >
            <img src={src} alt={`ROUO ${handle} editorial ${index + 1}`} loading="lazy" />
            <span className="instagram-overlay" aria-hidden="true">
              <Icon name="instagram" size={24} />
              <span>{handle}</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { products, founder, taxonomy, settings } = useShopStore();
  const homeRef = useRef<HTMLDivElement>(null);
  const cats = useMemo(() => taxonomyNames(taxonomy.categories, products.map(p => p.category)), [products, taxonomy]);
  const cols = useMemo(
    () => taxonomyNames(taxonomy.collections, products.map(p => p.collection)),
    [products, taxonomy],
  );
  const countFor = (c: string) => countCategory(products, c);
  const featured = settings.featured || [];
  const baseEdit = [...products.filter(p => p.newArrival), ...products.filter(p => p.bestseller && !p.newArrival)];
  const newAndBest = [
    ...featured.flatMap(id => products.filter(p => p.id === id)),
    ...baseEdit.filter(p => !featured.includes(p.id)),
  ].slice(0, 4);
  const fromPrice = (col: string) => {
    const list = products.filter(p => inCollection(p, col));
    return list.length ? Math.min(...list.map(p => p.price)) : 0;
  };
  const coverFor = (col: string) => products.find(p => inCollection(p, col))?.image;
  // A category or collection tile prefers its own uploaded image and only falls
  // back to a product photo when no image has been set.
  const catImage = (name: string) =>
    taxonomy.categories.find(c => c.name === name)?.image || products.find(p => inCategory(p, name))?.image;
  const colImage = (name: string) => taxonomy.collections.find(c => c.name === name)?.image || coverFor(name);

  // Distinct product photography powers the editorial fallbacks (hero, side
  // banners and Instagram grid) until dedicated photos are uploaded.
  const photoPool = [...new Set([...products.filter(p => p.bestseller).map(p => p.image), ...products.map(p => p.image)].filter(Boolean))];
  const bannerList = settings.banners || [];
  const activeBanners = bannerList.filter(entry => entry.active);
  const chosenBanners = activeBanners.length ? activeBanners : bannerList.slice(0, 1);
  const heroSlides: HeroSlide[] = (
    chosenBanners.length
      ? chosenBanners
      : [
          {
            id: "BNR-HERO",
            eyebrow: "",
            title: "Carry your style.",
            subtitle: "Modern silhouettes, thoughtfully crafted for every beautiful chapter.",
            image: "",
            href: "/shop",
            active: true,
          },
        ]
  ).map((entry, index) => ({
    id: entry.id || `hero-${index}`,
    eyebrow: entry.eyebrow || (index === 0 ? "THE NEW COLLECTION" : "THE ROUO EDIT"),
    title: entry.title || "Carry your style.",
    subtitle: entry.subtitle || "Modern silhouettes, thoughtfully crafted for every beautiful chapter.",
    image: entry.image || (photoPool.length ? photoPool[index % photoPool.length] : ""),
    href: entry.href || "/shop",
  }));

  const configuredSide = (settings.sideBanners || [])
    .filter(entry => entry.active && (entry.title || entry.image))
    .slice(0, 4)
    .map<EditorialTile>((entry, index) => ({
      id: entry.id || `side-${index}`,
      eyebrow: entry.eyebrow || "THE ROUO EDIT",
      title: entry.title || "The ROUO edit",
      subtitle: entry.subtitle || "",
      image: entry.image,
      href: entry.href || "/shop",
    }));
  const fallbackSide: EditorialTile[] = cols.slice(0, 2).map((col, index) => {
    const from = fromPrice(col);
    return {
      id: `collection-${col}`,
      eyebrow: index === 0 ? "THE EVERYDAY EDIT" : "THE EVENING EDIT",
      title: `${col} Collection`,
      subtitle: from ? `Thoughtful silhouettes from ${money(from)}` : "Explore the edit",
      image: colImage(col) || (photoPool.length ? photoPool[(index + 1) % photoPool.length] : ""),
      href: `/shop?collection=${encodeURIComponent(col)}`,
    };
  });
  const sideItems = configuredSide.length ? configuredSide : fallbackSide;
  const [newsletterMsg, setNewsletterMsg] = useState("");
  const signature = newAndBest.map(p => p.id).join(",");

  // Gentle scroll reveals: elements start slightly lower and fade up as they
  // enter the viewport, staggered through --reveal-delay. With reduced motion
  // (or no IntersectionObserver) everything stays visible immediately.
  useEffect(() => {
    const root = homeRef.current;
    if (!root) return;
    if (typeof window === "undefined") return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!items.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") {
      items.forEach(item => item.classList.add("is-in"));
      return;
    }
    root.setAttribute("data-reveal-ready", "true");
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    items.forEach(item => observer.observe(item));
    return () => {
      observer.disconnect();
      root.removeAttribute("data-reveal-ready");
    };
  }, [signature]);

  return (
    <div className="home" ref={homeRef}>
      <HeroCarousel slides={heroSlides} />

      {/* Full-width sale slot directly below the hero. Hidden entirely when no sale is active. */}
      <SaleBannerStrip banner={settings.saleBanner} />

      <section className="section shop-by" data-reveal>
        <CategoryCarousel cats={cats} imageFor={catImage} countFor={countFor} total={uniqueProducts(products).length} />
      </section>

      <SideBanners items={sideItems} />

      <section className="section home-new">
        <div className="section-heading row" data-reveal>
          <div>
            <p className="eyebrow">JUST ARRIVED</p>
            <h2>New favourites</h2>
          </div>
          <Link href="/shop?new=true">
            View all <Icon name="arrow" size={14} />
          </Link>
        </div>
        <div className="product-grid">
          {newAndBest.map((p, index) => (
            <ProductCard key={p.id} product={p} revealDelay={index * 80} />
          ))}
        </div>
      </section>

      <section className="visual-search" data-reveal>
        <div>
          <span className="visual-search-icon" aria-hidden="true">
            <Icon name="camera" size={22} />
          </span>
          <p className="eyebrow">IMAGE SEARCH</p>
          <h2>Found a bag you love?</h2>
          <p>Upload a photo and discover similar ROUO designs.</p>
        </div>
        <Link href="/search" className="button outline">
          Search with a photo <Icon name="camera" size={16} />
        </Link>
      </section>

      <div className="collections-section" data-reveal>
        <div className="collections-heading">
          <div>
            <p className="eyebrow">THE COLLECTIONS</p>
            <h2>Three moods, one signature</h2>
          </div>
          <span className="collections-note">From everyday ease to evening polish</span>
        </div>
        <div className="collections">
          {cols.map((col, index) => {
            const img = colImage(col);
            const from = fromPrice(col);
            return (
              <Link
                href={`/shop?collection=${encodeURIComponent(col)}`}
                key={col}
                className="collection-card"
                data-reveal
                style={{ "--reveal-delay": `${index * 100}ms` } as CSSProperties}
              >
                {img ? (
                  <img src={img} alt={`${col} collection`} loading="lazy" />
                ) : (
                  <span className="category-placeholder">ROUO</span>
                )}
                <span className="collection-index" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="collection-copy">
                  <p className="collection-eyebrow">{col} collection</p>
                  <h2>{col} Collection</h2>
                  <div className="collection-meta">
                    <span>{from ? `From ${money(from)}` : "Explore the edit"}</span>
                    <span className="collection-cta">
                      Discover <Icon name="arrow" size={14} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      <InstagramGallery data={settings.instagram} fallbackImages={photoPool} href={settings.footer.instagram} />

      <FounderSection founder={founder} />

      <section className="newsletter" data-reveal>
        <p className="eyebrow">THE ROUO LETTER</p>
        <h2>Join our inner circle</h2>
        <p>Early access, styling notes and private previews.</p>
        <form
          onSubmit={e => {
            e.preventDefault();
            setNewsletterMsg("Welcome to the inner circle — please check your inbox to confirm.");
          }}
        >
          <input type="email" required aria-label="Email address" placeholder="Email address" />
          <button type="submit" aria-label="Subscribe">
            <Icon name="arrow" size={18} />
          </button>
        </form>
        {newsletterMsg && <p role="status">{newsletterMsg}</p>}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Catalogue (/shop)                                                   */
/* ------------------------------------------------------------------ */

const PRICE_MIN = 0;
const PRICE_MAX = 15000;
const PRICE_STEP = 250;

const PRICE_BANDS: [string, number, number][] = [
  ["Under ₹1,000", 0, 1000],
  ["₹1,000 – ₹2,500", 1000, 2500],
  ["₹2,500 – ₹5,000", 2500, 5000],
  ["₹5,000 – ₹10,000", 5000, 10000],
  ["₹10,000 & above", 10000, PRICE_MAX],
];

const clampPrice = (value: number) => Math.min(PRICE_MAX, Math.max(PRICE_MIN, Math.round(value)));

export function Catalogue({
  title,
  subtitle,
  initialCategory,
  initialCollection,
  initialNew,
  initialSale,
  initialColour,
}: {
  title: string;
  subtitle?: string;
  initialCategory?: string;
  initialCollection?: string;
  initialNew?: boolean;
  initialSale?: boolean;
  initialColour?: string;
}) {
  const { products, taxonomy } = useShopStore();
  const [category, setCategory] = useState(initialCategory || "");
  const [collection, setCollection] = useState(initialCollection || "");
  const [colour, setColour] = useState(initialColour || "");
  const [minPrice, setMinPrice] = useState(PRICE_MIN);
  const [maxPrice, setMaxPrice] = useState(PRICE_MAX);
  const [availability, setAvailability] = useState("");
  const [material, setMaterial] = useState("");
  const [size, setSize] = useState("");
  const [minDiscount, setMinDiscount] = useState(0);
  const [onlyNew, setOnlyNew] = useState(!!initialNew);
  const [onlyBest, setOnlyBest] = useState(false);
  const [sort, setSort] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);
  // Shop links are server-rendered and /shop remounts this component with a key
  // built from the URL filters, so the initial props are authoritative and no
  // state-syncing effect is needed.
  const created = (p: Product) => (p.createdAt ? new Date(p.createdAt).getTime() : p.id * 1000);
  let items = filterProducts(products, {
    category,
    collection,
    colour,
    minPrice,
    maxPrice,
    availability: availability as "" | "In Stock" | "Out of Stock",
    material,
    size,
    minDiscount,
    onlyNew,
    onlyBest,
    saleOnly: !!initialSale,
  });
  items = [...items];
  if (sort === "low") items.sort((a, b) => a.price - b.price);
  else if (sort === "high") items.sort((a, b) => b.price - a.price);
  else if (sort === "discount") items.sort((a, b) => discount(b) - discount(a));
  else if (sort === "bestselling") items.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
  else if (sort === "popular")
    items.sort((a, b) => (b.rating || 0) * (b.ratingCount || 1) - (a.rating || 0) * (a.ratingCount || 1));
  else if (sort === "rating") items.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else if (sort === "oldest") items.sort((a, b) => created(a) - created(b));
  else items.sort((a, b) => created(b) - created(a));

  const allCats = taxonomyNames(taxonomy.categories, products.map(p => p.category));
  const allCollections = taxonomyNames(
    taxonomy.collections,
    products.flatMap(p => (p.collections?.length ? p.collections : [p.collection])),
  );
  const allColours = [...new Set(products.flatMap(p => p.colors))].sort();
  const allMaterials = [...new Set(products.map(p => p.material).filter(Boolean))];
  const allSizes = [...new Set(products.map(p => p.size).filter(Boolean))];
  const priceFiltered = minPrice > PRICE_MIN || maxPrice < PRICE_MAX;
  const activeCount =
    [category, collection, availability, material, size, onlyNew, onlyBest, minDiscount > 0].filter(Boolean).length +
    (colour ? 1 : 0) +
    (priceFiltered ? 1 : 0);

  const clear = () => {
    setCategory("");
    setCollection("");
    setColour("");
    setMinPrice(PRICE_MIN);
    setMaxPrice(PRICE_MAX);
    setAvailability("");
    setMaterial("");
    setSize("");
    setMinDiscount(0);
    setOnlyNew(false);
    setOnlyBest(false);
    setSort("newest");
  };

  // Dual-thumb price range: the lower thumb never crosses the upper one.
  const setMinThumb = (value: number) => {
    const next = clampPrice(value);
    setMinPrice(next);
    if (next > maxPrice) setMaxPrice(next);
  };
  const setMaxThumb = (value: number) => {
    const next = clampPrice(value);
    setMaxPrice(next);
    if (next < minPrice) setMinPrice(next);
  };
  const onMinNumber = (value: string) => {
    const next = clampPrice(Number(value) || 0);
    setMinPrice(next);
    if (next > maxPrice) setMaxPrice(next);
  };
  const onMaxNumber = (value: string) => {
    const next = clampPrice(Number(value) || 0);
    setMaxPrice(next);
    if (next < minPrice) setMinPrice(next);
  };

  const fillStart = ((minPrice - PRICE_MIN) / (PRICE_MAX - PRICE_MIN)) * 100;
  const fillEnd = ((maxPrice - PRICE_MIN) / (PRICE_MAX - PRICE_MIN)) * 100;

  return (
    <main className="catalogue">
      <div className="catalogue-heading">
        <p className="eyebrow">ROUO COLLECTION</p>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        <p className="design-count">
          {title} · {items.length} {items.length === 1 ? "Design" : "Designs"}
        </p>
      </div>

      <div className="catalogue-toolbar">
        <button type="button" className="toolbar-filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
          <Icon name="filter" size={15} />
          {showFilters ? "Hide Filters" : "Filter & Refine"}
          {activeCount ? ` (${activeCount})` : ""}
        </button>
        <span className="toolbar-count">
          {items.length} {items.length === 1 ? "Design" : "Designs"}
        </span>
        <label className="toolbar-sort">
          <span>Sort by</span>
          <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort products">
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="bestselling">Bestselling</option>
            <option value="popular">Most Popular</option>
            <option value="rating">Highest Rated</option>
            <option value="low">Price: Low to High</option>
            <option value="high">Price: High to Low</option>
            <option value="discount">Highest Discount</option>
          </select>
        </label>
      </div>

      {activeCount > 0 && (
        <div className="applied-filters">
          {category && (
            <button type="button" onClick={() => setCategory("")}>
              {displayCategory(category)} <span aria-hidden="true">×</span>
            </button>
          )}
          {collection && (
            <button type="button" onClick={() => setCollection("")}>
              {collection} <span aria-hidden="true">×</span>
            </button>
          )}
          {colour && (
            <button type="button" onClick={() => setColour("")}>
              {colour} <span aria-hidden="true">×</span>
            </button>
          )}
          {material && (
            <button type="button" onClick={() => setMaterial("")}>
              {material} <span aria-hidden="true">×</span>
            </button>
          )}
          {size && (
            <button type="button" onClick={() => setSize("")}>
              {size} <span aria-hidden="true">×</span>
            </button>
          )}
          {minDiscount > 0 && (
            <button type="button" onClick={() => setMinDiscount(0)}>
              {minDiscount}%+ off <span aria-hidden="true">×</span>
            </button>
          )}
          {onlyNew && (
            <button type="button" onClick={() => setOnlyNew(false)}>
              New arrivals <span aria-hidden="true">×</span>
            </button>
          )}
          {onlyBest && (
            <button type="button" onClick={() => setOnlyBest(false)}>
              Bestsellers <span aria-hidden="true">×</span>
            </button>
          )}
          {initialSale && (
            <button type="button" disabled title="Sale view comes from the link you opened">
              On sale <span aria-hidden="true">×</span>
            </button>
          )}
          {priceFiltered && (
            <button
              type="button"
              onClick={() => {
                setMinPrice(PRICE_MIN);
                setMaxPrice(PRICE_MAX);
              }}
            >
              {money(minPrice)} – {money(maxPrice)} <span aria-hidden="true">×</span>
            </button>
          )}
          <button type="button" className="clear-inline" onClick={clear}>
            Clear all filters
          </button>
        </div>
      )}

      <div className={showFilters ? "catalogue-layout filters-open" : "catalogue-layout"}>
        <aside className="filters" aria-label="Product filters">
          <div className="filters-head">
            <p className="eyebrow">REFINE</p>
            <div>
              <strong>Filter &amp; Refine</strong>
              <span>{activeCount ? `${activeCount} active` : "All products"}</span>
            </div>
          </div>

          <div className="filter-group">
            <h3>Category</h3>
            <div className="filter-list">
              {allCats.map(c => (
                <button
                  type="button"
                  className={category === c ? "active" : ""}
                  aria-pressed={category === c}
                  key={c}
                  onClick={() => setCategory(category === c ? "" : c)}
                >
                  <span>{displayCategory(c)}</span>
                  <em>{countCategory(products, c)}</em>
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h3>Collection</h3>
            <div className="filter-list">
              {allCollections.map(c => (
                <button
                  type="button"
                  className={collection === c ? "active" : ""}
                  aria-pressed={collection === c}
                  key={c}
                  onClick={() => setCollection(collection === c ? "" : c)}
                >
                  <span>{c}</span>
                  <em>{countCollection(products, c)}</em>
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h3>Colour</h3>
            <div className="filter-colours">
              {allColours.map(c => {
                const on = colour.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    type="button"
                    key={c}
                    aria-pressed={on}
                    className={on ? "active" : ""}
                    onClick={() => setColour(toggleColour(colour, c))}
                  >
                    <span className="swatch" style={{ background: colorHex(c) }} />
                    {c}
                    <span>{uniqueProducts(products).filter(p => hasColour(p, c)).length}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="filter-group">
            <h3>Price</h3>
            <div className="price-range-wrap">
              <div className="price-slider">
                <span className="price-slider-track" />
                <span
                  className="price-slider-fill"
                  style={{ left: `${fillStart}%`, right: `${100 - fillEnd}%` }}
                />
                <input
                  type="range"
                  className="price-range price-range-min"
                  min={PRICE_MIN}
                  max={PRICE_MAX}
                  step={PRICE_STEP}
                  value={minPrice}
                  onChange={e => setMinThumb(Number(e.target.value))}
                  aria-label="Minimum price"
                  aria-valuetext={money(minPrice)}
                />
                <input
                  type="range"
                  className="price-range price-range-max"
                  min={PRICE_MIN}
                  max={PRICE_MAX}
                  step={PRICE_STEP}
                  value={maxPrice}
                  onChange={e => setMaxThumb(Number(e.target.value))}
                  aria-label="Maximum price"
                  aria-valuetext={money(maxPrice)}
                />
              </div>
              <p className="price-readout">
                <strong>{money(minPrice)}</strong> to <strong>{money(maxPrice)}</strong>
              </p>
              <div className="price-inputs">
                <label>
                  <span>Min ₹</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={PRICE_MIN}
                    max={maxPrice}
                    step={PRICE_STEP}
                    value={minPrice}
                    onChange={e => onMinNumber(e.target.value)}
                    aria-label="Minimum price in rupees"
                  />
                </label>
                <span className="price-inputs-dash" aria-hidden="true">
                  —
                </span>
                <label>
                  <span>Max ₹</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={minPrice}
                    max={PRICE_MAX}
                    step={PRICE_STEP}
                    value={maxPrice}
                    onChange={e => onMaxNumber(e.target.value)}
                    aria-label="Maximum price in rupees"
                  />
                </label>
              </div>
              <div className="filter-bands">
                {PRICE_BANDS.map(([label, min, max]) => {
                  const on = minPrice === min && maxPrice === max;
                  return (
                    <button
                      type="button"
                      key={label}
                      className={on ? "active" : ""}
                      onClick={() => {
                        setMinPrice(min);
                        setMaxPrice(max);
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="filter-group">
            <h3>Discount</h3>
            <div className="filter-options">
              {[0, 10, 20, 30, 40, 50].map(d => (
                <button
                  type="button"
                  key={d}
                  className={minDiscount === d ? "active" : ""}
                  onClick={() => setMinDiscount(d)}
                >
                  {d === 0 ? "All discounts" : `${d}% or more`}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group filter-group-split">
            <label>
              <h3>Material</h3>
              <select value={material} onChange={e => setMaterial(e.target.value)} aria-label="Material">
                <option value="">All materials</option>
                {allMaterials.map(m => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              <h3>Size</h3>
              <select value={size} onChange={e => setSize(e.target.value)} aria-label="Size">
                <option value="">All sizes</option>
                {allSizes.map(s => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="filter-group">
            <h3>Availability</h3>
            <div className="filter-options filter-options-row">
              <button
                type="button"
                className={availability === "In Stock" ? "active" : ""}
                onClick={() => setAvailability(availability === "In Stock" ? "" : "In Stock")}
              >
                In Stock
              </button>
              <button
                type="button"
                className={availability === "Out of Stock" ? "active" : ""}
                onClick={() => setAvailability(availability === "Out of Stock" ? "" : "Out of Stock")}
              >
                Out of Stock
              </button>
            </div>
          </div>

          <div className="filter-group">
            <h3>Tags</h3>
            <div className="filter-options filter-options-row">
              <button type="button" className={onlyNew ? "active" : ""} onClick={() => setOnlyNew(!onlyNew)}>
                New Arrivals
              </button>
              <button type="button" className={onlyBest ? "active" : ""} onClick={() => setOnlyBest(!onlyBest)}>
                Bestsellers
              </button>
            </div>
          </div>

          <button type="button" className="clear" onClick={clear} disabled={activeCount === 0}>
            Clear all filters
          </button>
        </aside>

        <div className="catalogue-main">
          {items.length ? (
            <div className="product-grid shop-grid">
              {items.map(p => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h2>No products match these filters</h2>
              <p>Try removing a filter or two.</p>
              <button type="button" className="button" onClick={clear}>
                Clear all filters
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
