"use client";

import Link from "next/link";
import { Header, Footer } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";
import { money } from "@/lib/catalog";

const SHIPPING_THRESHOLD = 2500;
const SHIPPING_FEE = 99;

// The bag lives in localStorage and is read back right after mount
// (store.hydrated). Until then a lightweight skeleton is shown, so the empty
// state never flashes for a customer who has items, and no extra catalogue or
// taxonomy request is made — the layout already supplied both on the server.
export default function Cart() {
  const { products, cart, hydrated, updateCartQuantity, removeFromCart } = useShopStore();
  const rows = cart
    .map(item => ({ item, product: products.find(p => p.id === item.productId) }))
    .filter(row => row.product);
  const count = rows.reduce((sum, row) => sum + row.item.quantity, 0);
  const subtotal = rows.reduce((sum, row) => sum + (row.product?.price || 0) * row.item.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  const remaining = Math.max(0, SHIPPING_THRESHOLD - subtotal);
  const meter = Math.min(100, Math.round((subtotal / SHIPPING_THRESHOLD) * 100));

  return (
    <>
      <Header />
      <main className="catalogue cart-page">
        <div className="catalogue-heading">
          <p className="eyebrow">YOUR SELECTION</p>
          <h1>Shopping Bag</h1>
          {hydrated && rows.length > 0 && (
            <p className="cart-count-line">
              {count} {count === 1 ? "piece" : "pieces"} reserved for you
            </p>
          )}
        </div>

        {!hydrated ? (
          <div className="cart-layout cart-skeleton" aria-busy="true" aria-label="Loading your bag">
            <div className="cart-items">
              {[0, 1, 2].map(index => (
                <div className="cart-row cart-skeleton-row" key={index}>
                  <span className="skeleton cart-skeleton-image" />
                  <div className="cart-skeleton-copy">
                    <span className="skeleton cart-skeleton-line" style={{ width: "26%" }} />
                    <span className="skeleton cart-skeleton-line cart-skeleton-title" style={{ width: "58%" }} />
                    <span className="skeleton cart-skeleton-line" style={{ width: "34%" }} />
                  </div>
                  <span className="skeleton cart-skeleton-qty" />
                </div>
              ))}
            </div>
            <aside className="order-summary cart-skeleton-summary" aria-hidden="true">
              <span className="skeleton cart-skeleton-line cart-skeleton-title" style={{ width: "52%" }} />
              <span className="skeleton cart-skeleton-line" style={{ width: "100%" }} />
              <span className="skeleton cart-skeleton-line" style={{ width: "100%" }} />
              <span className="skeleton cart-skeleton-line cart-skeleton-title" style={{ width: "70%" }} />
              <span className="skeleton cart-skeleton-button" />
            </aside>
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-state cart-empty">
            <span className="cart-empty-mark" aria-hidden="true">
              ✦
            </span>
            <h2>Your bag is empty</h2>
            <p>Discover a piece that feels uniquely yours.</p>
            <Link href="/shop" className="button">
              Continue shopping <span aria-hidden="true">→</span>
            </Link>
          </div>
        ) : (
          <div className="cart-layout">
            <div className="cart-items">
              {rows.map(({ item, product }) =>
                product ? (
                  <article className="cart-row" key={`${item.productId}-${item.colour}`}>
                    <Link href={`/product/${product.slug}`} className="cart-row-image" aria-label={product.name}>
                      {product.image ? (
                        <img src={product.image} alt="" loading="lazy" />
                      ) : (
                        <span className="product-placeholder" aria-hidden="true">
                          <span>ROUO</span>
                        </span>
                      )}
                    </Link>
                    <div className="cart-row-info">
                      <p className="product-category">
                        {product.category} · {product.collection}
                      </p>
                      <h2>
                        <Link href={`/product/${product.slug}`}>{product.name}</Link>
                      </h2>
                      {item.colour && <p className="cart-row-colour">Colour: {item.colour}</p>}
                      <p className="cart-row-price">
                        {money(product.price)}
                        {product.mrp > product.price && <s>{money(product.mrp)}</s>}
                      </p>
                    </div>
                    <div className="cart-row-side">
                      <div className="quantity">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${product.name}`}
                          onClick={() => updateCartQuantity(item.productId, item.colour, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${product.name}`}
                          onClick={() => updateCartQuantity(item.productId, item.colour, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <strong className="cart-row-total">{money(product.price * item.quantity)}</strong>
                      <button
                        type="button"
                        className="remove-link"
                        onClick={() => removeFromCart(item.productId, item.colour)}
                      >
                        Remove
                      </button>
                    </div>
                  </article>
                ) : null,
              )}
            </div>

            <aside className="order-summary">
              <h2>Order summary</h2>
              <p>
                <span>Subtotal ({count} {count === 1 ? "item" : "items"})</span>
                <strong>{money(subtotal)}</strong>
              </p>
              <p>
                <span>Shipping</span>
                <strong>{shipping === 0 ? "Complimentary" : money(shipping)}</strong>
              </p>
              {shipping > 0 && (
                <div className="cart-shipping-note">
                  <span>
                    Add <strong>{money(remaining)}</strong> more for complimentary shipping
                  </span>
                  <div className="cart-shipping-meter" aria-hidden="true">
                    <i style={{ width: `${meter}%` }} />
                  </div>
                </div>
              )}
              <div className="summary-total">
                <span>Total</span>
                <strong>{money(subtotal + shipping)}</strong>
              </div>
              <Link href="/checkout" className="button dark-button checkout-button">
                Proceed to checkout
              </Link>
              <Link href="/shop" className="cart-continue">
                Continue shopping
              </Link>
              <p className="cart-secure">
                <span aria-hidden="true">✦</span> Secure checkout · UPI, cards &amp; net banking
              </p>
            </aside>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
