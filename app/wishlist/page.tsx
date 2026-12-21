"use client";

import Link from "next/link";
import { Header, Footer, ProductCard } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";

export default function Wishlist() {
  const { products, wishlist, toggleWishlist, moveWishlistToCart } = useShopStore();
  const saved = products.filter((p) => wishlist.includes(p.id));
  return (
    <>
      <Header />
      <main className="catalogue">
        <div className="catalogue-heading">
          <p className="eyebrow">YOUR FAVOURITES</p>
          <h1>Wishlist</h1>
        </div>
        {saved.length === 0 ? (
          <div className="empty-state">
            <h2>Your wishlist is empty</h2>
            <p>Save pieces you love and find them here.</p>
            <Link href="/shop" className="button">
              Discover the collection
            </Link>
          </div>
        ) : (
          <div className="product-grid shop-grid">
            {saved.map((p) => (
              <div key={p.id} className="wishlist-item">
                <ProductCard product={p} />
                <button className="wishlist-action" onClick={() => moveWishlistToCart(p.id)}>
                  Move to Cart
                </button>
                <button className="remove-link" onClick={() => toggleWishlist(p.id)}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
