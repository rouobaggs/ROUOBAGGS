import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { readAllProducts } from "@/lib/admin/data";
import { logActivity, readSettings, uid, writeSettings } from "@/lib/admin/store";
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
