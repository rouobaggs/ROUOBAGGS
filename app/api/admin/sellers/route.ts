import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readAllProducts, readOrders } from "@/lib/admin/data";
import { logActivity, readSellers, readSettings, uid, writeSellers } from "@/lib/admin/store";
import { withLock } from "@/lib/server-store";
import type { Seller, SellerStatus } from "@/lib/admin/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type SellerPerformance = {
  products: number;
  pending: number;
  units: number;
  revenue: number;
  orders: number;
};

const createSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  ownerName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(20),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  gstin: z.string().trim().max(20).optional().default(""),
  categories: z.array(z.string().trim().max(40)).max(10).optional().default([]),
  commission: z.number().min(0).max(50).optional(),
  notes: z.string().trim().max(500).optional().default(""),
});

export async function GET() {
  if (!(await requirePermission("sellers"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const [sellers, allProducts, orders] = await Promise.all([readSellers(), readAllProducts(), readOrders()]);
  const sellerProducts = allProducts.filter(product => product.sellerId);

  const performance: Record<string, SellerPerformance> = {};
  for (const seller of sellers) {
    performance[seller.id] = { products: 0, pending: 0, units: 0, revenue: 0, orders: 0 };
  }
  for (const product of sellerProducts) {
    const row = performance[product.sellerId!];
    if (!row) continue;
    row.products += 1;
    if (product.approvalStatus === "PENDING") row.pending += 1;
  }

  const owner = new Map(allProducts.map(product => [product.id, product.sellerId]));
  const orderSets = new Map<string, Set<string>>();
  for (const order of orders.filter(entry => entry.paymentStatus === "PAID")) {
    for (const item of order.items || []) {
      const sellerId = item.productId ? owner.get(item.productId) : undefined;
      if (!sellerId || !performance[sellerId]) continue;
      const row = performance[sellerId];
      row.units += item.quantity;
      row.revenue += (item.unitPrice || 0) * item.quantity;
      const set = orderSets.get(sellerId) || new Set<string>();
      set.add(order.orderNumber);
      orderSets.set(sellerId, set);
    }
  }
  for (const [sellerId, set] of orderSets) performance[sellerId].orders = set.size;

  return NextResponse.json({ sellers, products: sellerProducts, performance });
}

export async function POST(request: Request) {
  const admin = await requirePermission("sellers");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the seller details and try again." },
      { status: 400 },
    );
  }

  const settings = await readSettings();
  const result = await withLock("sellers.json", async () => {
    const sellers = await readSellers();
    if (sellers.some(seller => seller.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      return { error: "A seller with that email already exists.", status: 409 };
    }
    const seller: Seller = {
      id: uid("SEL"),
      businessName: parsed.data.businessName,
      ownerName: parsed.data.ownerName,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone,
      city: parsed.data.city,
      state: parsed.data.state,
      gstin: parsed.data.gstin || undefined,
      categories: parsed.data.categories,
      status: "PENDING",
      commission: parsed.data.commission ?? settings.payments.commissionPercent,
      notes: parsed.data.notes || undefined,
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    await writeSellers([seller, ...sellers]);
    await logActivity(admin.email, "Received seller application", seller.businessName);
    return { seller, sellers: [seller, ...sellers] };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

const patchSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["approve", "reject", "suspend", "reactivate"]).optional(),
  commission: z.number().min(0).max(50).optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("sellers");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid seller update" }, { status: 400 });

  const result = await withLock("sellers.json", async () => {
    const sellers = await readSellers();
    const seller = sellers.find(entry => entry.id === parsed.data.id);
    if (!seller) return { error: "That seller no longer exists.", status: 404 };

    const next: SellerStatus | null =
      parsed.data.action === "approve" || parsed.data.action === "reactivate"
        ? "ACTIVE"
        : parsed.data.action === "reject"
          ? "REJECTED"
          : parsed.data.action === "suspend"
            ? "SUSPENDED"
            : null;

    if (next) {
      seller.status = next;
      seller.reviewedAt = new Date().toISOString();
    }
    if (parsed.data.commission !== undefined) seller.commission = parsed.data.commission;
    if (parsed.data.notes !== undefined) seller.notes = parsed.data.notes;

    await writeSellers(sellers);
    await logActivity(
      admin.email,
      next ? `Seller ${next.toLowerCase()}` : "Updated seller",
      `${seller.businessName}${parsed.data.commission !== undefined ? ` · ${seller.commission}% commission` : ""}`,
    );
    return { seller, sellers };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export async function DELETE(request: Request) {
  const admin = await requirePermission("sellers");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Seller id required" }, { status: 400 });

  const result = await withLock("sellers.json", async () => {
    const sellers = await readSellers();
    const seller = sellers.find(entry => entry.id === id);
    if (!seller) return { error: "That seller no longer exists.", status: 404 };
    const products = await readAllProducts();
    if (products.some(product => product.sellerId === id)) {
      return { error: "Move or delete this seller's products before removing the seller.", status: 409 };
    }
    const next = sellers.filter(entry => entry.id !== id);
    await writeSellers(next);
    await logActivity(admin.email, "Deleted seller", seller.businessName);
    return { success: true, sellers: next };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
