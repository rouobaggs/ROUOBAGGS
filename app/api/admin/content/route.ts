import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { readAllProducts } from "@/lib/admin/data";
import { logActivity, readSettings, uid, writeSettings } from "@/lib/admin/store";
import { normalizeSaleBanner } from "@/lib/sale-banner";
import { readTaxonomy } from "@/lib/taxonomy";
import type { Banner } from "@/lib/admin/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const write = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET() {
  if (!(await requirePermission("content"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }
  const [settings, products, taxonomy] = await Promise.all([readSettings(), readAllProducts(), readTaxonomy()]);
  return NextResponse.json({
    settings,
    products: products.map(product => ({
      id: product.id,
      name: product.name,
      image: product.image,
      price: product.price,
      category: product.category,
      active: product.active !== false,
    })),
    collections: taxonomy.collections,
  });
}

export async function PATCH(request: Request) {
  const admin = await requirePermission("content");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid content update" }, { status: 400 });

  const current = await readSettings();
  const next = { ...current };
  const changes: string[] = [];

  if (body.announcement !== undefined) {
    next.announcement = write(body.announcement, 200);
    changes.push("announcement");
  }

  if (body.about !== undefined) {
    next.about = write(body.about, 2000);
    changes.push("about");
  }

  if (body.contact && typeof body.contact === "object") {
    const contact = body.contact as Record<string, unknown>;
    next.contact = {
      email: write(contact.email, 160) || current.contact.email,
      phone: write(contact.phone, 40),
      address: write(contact.address, 300),
      hours: write(contact.hours, 120) || current.contact.hours,
    };
    if (next.contact.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(next.contact.email)) {
      return NextResponse.json({ error: "Enter a valid contact email address." }, { status: 400 });
    }
    changes.push("contact details");
  }

  if (body.footer && typeof body.footer === "object") {
    const footer = body.footer as Record<string, unknown>;
    const instagram = write(footer.instagram, 300);
    if (instagram && !/^https?:\/\//i.test(instagram)) {
      return NextResponse.json({ error: "The Instagram link must start with http:// or https://." }, { status: 400 });
    }
    next.footer = {
      tagline: write(footer.tagline, 200) || current.footer.tagline,
      instagram,
    };
    changes.push("footer");
  }

  if (body.logo !== undefined) {
    next.logo = write(body.logo, 600);
    changes.push(next.logo ? "brand logo" : "brand wordmark");
  }

  if (body.banners !== undefined) {
    if (!Array.isArray(body.banners)) return NextResponse.json({ error: "Banners must be a list." }, { status: 400 });
    const banners: Banner[] = body.banners
      .slice(0, 10)
      .map(entry => {
        const banner = (entry || {}) as Record<string, unknown>;
        return {
          id: write(banner.id, 40) || uid("BNR"),
          title: write(banner.title, 80),
          subtitle: write(banner.subtitle, 200),
          eyebrow: write(banner.eyebrow, 60),
          image: write(banner.image, 600),
          href: write(banner.href, 300) || "/shop",
          active: Boolean(banner.active),
        };
      })
      .filter(banner => banner.title);
    if (!banners.length) return NextResponse.json({ error: "Keep at least one banner with a title." }, { status: 400 });
    next.banners = banners;
    changes.push("homepage banners");
  }

  if (body.sideBanners !== undefined) {
    if (!Array.isArray(body.sideBanners)) return NextResponse.json({ error: "Side banners must be a list." }, { status: 400 });
    next.sideBanners = body.sideBanners
      .slice(0, 6)
      .map(entry => {
        const banner = (entry || {}) as Record<string, unknown>;
        return {
          id: write(banner.id, 40) || uid("SIDE"),
          title: write(banner.title, 80),
          subtitle: write(banner.subtitle, 200),
          eyebrow: write(banner.eyebrow, 60),
          image: write(banner.image, 600),
          href: write(banner.href, 300) || "/shop",
          active: Boolean(banner.active),
        };
      })
      .filter(banner => banner.title || banner.image);
    changes.push("side banners");
  }

  if (body.instagram !== undefined) {
    if (!body.instagram || typeof body.instagram !== "object" || Array.isArray(body.instagram)) {
      return NextResponse.json({ error: "The Instagram section must be an object." }, { status: 400 });
    }
    const instagram = body.instagram as Record<string, unknown>;
    next.instagram = {
      title: write(instagram.title, 80) || current.instagram.title,
      handle: write(instagram.handle, 40),
      caption: write(instagram.caption, 220),
      images: Array.isArray(instagram.images)
        ? instagram.images.map(image => write(image, 600)).filter(Boolean).slice(0, 12)
        : current.instagram.images,
    };
    changes.push("Instagram gallery");
  }

  if (body.saleBanner !== undefined) {
    if (!body.saleBanner || typeof body.saleBanner !== "object" || Array.isArray(body.saleBanner)) {
      return NextResponse.json({ error: "The sale banner must be an object." }, { status: 400 });
    }
    // normalizeSaleBanner keeps only ROUO palette themes/layouts, clamps copy
    // lengths and rejects unsafe CTA links (javascript:, data:, ...).
    const incoming = body.saleBanner as Record<string, unknown>;
    next.saleBanner = normalizeSaleBanner({
      ...next.saleBanner,
      ...(incoming as Partial<typeof next.saleBanner>),
      source: incoming.source === undefined ? "manual" : (incoming.source as typeof next.saleBanner.source),
      generatedAt: incoming.source === "gemini" || incoming.source === "template" ? String(incoming.generatedAt || next.saleBanner.generatedAt) : "",
    });
    if (next.saleBanner.active && !next.saleBanner.title) {
      return NextResponse.json({ error: "Add a headline before switching the sale banner on." }, { status: 400 });
    }
    changes.push(next.saleBanner.active ? "sale banner (live)" : "sale banner (hidden)");
  }

  if (body.featured !== undefined) {
    if (!Array.isArray(body.featured)) return NextResponse.json({ error: "Featured products must be a list." }, { status: 400 });
    const products = await readAllProducts();
    const known = new Set(products.map(product => product.id));
    next.featured = [...new Set(body.featured.map(Number).filter(id => Number.isInteger(id) && known.has(id)))].slice(0, 8);
    changes.push("featured products");
  }

  if (!changes.length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

  const settings = await writeSettings(next);
  await logActivity(admin.email, "Updated storefront content", changes.join(", "));
  return NextResponse.json({ settings });
}
