import type { Metadata } from "next";
import "./globals.css";
import "./rouo.css";
import StorefrontChat from "@/components/StorefrontChat";
import { ShopStoreProvider } from "@/lib/shop-store";
import { getCatalogue, getTaxonomy } from "@/lib/server-data";
import { readFounder } from "@/lib/founder-server";
import { readSettings } from "@/lib/admin/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ROUO — Modern Handbags",
  description: "Discover thoughtfully crafted luxury handbags from ROUO.",
  openGraph: { title: "ROUO — Modern Handbags", description: "Modern silhouettes, thoughtfully crafted for every chapter.", type: "website" },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [products, taxonomy, founder, settings] = await Promise.all([
    getCatalogue(),
    getTaxonomy(),
    readFounder(),
    readSettings(),
  ]);
  // Only storefront-safe copy is sent to the browser.
  const storefrontSettings = {
    announcement: settings.announcement,
    logo: settings.logo,
    banners: settings.banners,
    sideBanners: settings.sideBanners,
    instagram: settings.instagram,
    saleBanner: settings.saleBanner,
    about: settings.about,
    contact: settings.contact,
    footer: settings.footer,
    featured: settings.featured,
  };
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <ShopStoreProvider initialProducts={products} initialTaxonomy={taxonomy} initialFounder={founder} initialSettings={storefrontSettings}>
          {children}
          <StorefrontChat />
        </ShopStoreProvider>
      </body>
    </html>
  );
}
