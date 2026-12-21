import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readOrders } from "@/lib/admin/data";
import {
  logActivity,
  normalizeCode,
  readCoupons,
  uid,
  writeCoupons,
} from "@/lib/admin/store";
import { withLock } from "@/lib/server-store";
import type { Coupon } from "@/lib/admin/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const codeRule = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters for the code")
  .max(24, "Keep the code under 24 characters")
  .regex(/^[A-Za-z0-9-]+$/, "Codes can use letters, numbers and dashes only");

const baseSchema = z.object({
  code: codeRule,
  description: z.string().trim().max(160).optional().default(""),
  type: z.enum(["PERCENT", "FLAT"]),
  value: z.number().min(1, "Enter a discount value").max(100000),
  minOrder: z.number().min(0).max(1000000).optional().default(0),
  maxDiscount: z.number().min(0).max(1000000).nullable().optional(),
  expiresAt: z.string().trim().max(40).optional().default(""),
  usageLimit: z.number().int().min(0).max(1000000).optional().default(0),
  active: z.boolean().optional().default(true),
});

// Discount value and cap have to agree with the coupon type, or the cart and the
// server total would compute different amounts.
function couponProblems(input: { type: Coupon["type"]; value: number; maxDiscount?: number | null; expiresAt?: string }) {
  if (input.type === "PERCENT" && input.value > 90) return "A percentage coupon cannot exceed 90%.";
  if (input.type === "FLAT" && input.value > 100000) return "That flat discount is too large.";
  if (input.type === "PERCENT" && input.maxDiscount != null && input.maxDiscount > 0 && input.maxDiscount < 1) {
    return "Set a cap of at least ₹1, or leave it blank.";
  }
  if (input.expiresAt) {
    const when = new Date(input.expiresAt).getTime();
    if (Number.isNaN(when)) return "Enter a valid expiry date.";
  }
  return null;
}

export async function GET() {
  if (!(await requirePermission("marketing"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }
  const [coupons, orders] = await Promise.all([readCoupons(), readOrders()]);

  // Redemptions and discount given come from real orders that carried the code.
  const usage: Record<string, { orders: number; discount: number; revenue: number }> = {};
  for (const order of orders) {
    const code = normalizeCode(order.coupon || "");
    if (!code) continue;
    const row = usage[code] || { orders: 0, discount: 0, revenue: 0 };
    row.orders += 1;
    row.discount += order.discount || 0;
    if (order.paymentStatus === "PAID") row.revenue += order.total || 0;
    usage[code] = row;
  }

  const now = Date.now();
  const enriched = coupons
    .map(coupon => {
      const stats = usage[coupon.code] || { orders: 0, discount: 0, revenue: 0 };
      const expires = coupon.expiresAt ? new Date(coupon.expiresAt).getTime() : null;
      const state: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED" | "PAUSED" = !coupon.active
        ? "PAUSED"
        : expires !== null && expires < now
          ? "EXPIRED"
          : coupon.usageLimit > 0 && coupon.used >= coupon.usageLimit
            ? "EXHAUSTED"
            : "ACTIVE";
      return { ...coupon, stats, state };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return NextResponse.json({
    coupons: enriched,
    totals: {
      all: coupons.length,
      active: enriched.filter(coupon => coupon.state === "ACTIVE").length,
      redemptions: coupons.reduce((sum, coupon) => sum + coupon.used, 0),
      discountGiven: Object.values(usage).reduce((sum, row) => sum + row.discount, 0),
      attributedRevenue: Object.values(usage).reduce((sum, row) => sum + row.revenue, 0),
    },
  });
}

export async function POST(request: Request) {
  const admin = await requirePermission("marketing");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = baseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the coupon details." }, { status: 400 });
  }
  const problem = couponProblems(parsed.data);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const code = normalizeCode(parsed.data.code);
  const result = await withLock("coupons.json", async () => {
    const coupons = await readCoupons();
    if (coupons.some(coupon => coupon.code === code)) {
      return { error: `Coupon ${code} already exists.`, status: 409 };
    }
    const coupon: Coupon = {
      id: uid("CPN"),
      code,
      description: parsed.data.description || "",
      type: parsed.data.type,
      value: Math.round(parsed.data.value),
      minOrder: Math.round(parsed.data.minOrder || 0),
      maxDiscount:
        parsed.data.type === "PERCENT" && parsed.data.maxDiscount ? Math.round(parsed.data.maxDiscount) : null,
      expiresAt: parsed.data.expiresAt || "",
      usageLimit: parsed.data.usageLimit || 0,
      used: 0,
      active: parsed.data.active,
      createdAt: new Date().toISOString(),
    };
    await writeCoupons([coupon, ...coupons]);
    await logActivity(admin.email, "Created coupon", `${coupon.code} · ${coupon.type === "PERCENT" ? `${coupon.value}%` : `₹${coupon.value}`} off`);
    return { coupon, coupons: [coupon, ...coupons] };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

const patchSchema = z.object({
  id: z.string().min(1),
  active: z.boolean().optional(),
  code: codeRule.optional(),
  description: z.string().trim().max(160).optional(),
  type: z.enum(["PERCENT", "FLAT"]).optional(),
  value: z.number().min(1).max(100000).optional(),
  minOrder: z.number().min(0).max(1000000).optional(),
  maxDiscount: z.number().min(0).max(1000000).nullable().optional(),
  expiresAt: z.string().trim().max(40).optional(),
  usageLimit: z.number().int().min(0).max(1000000).optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("marketing");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid coupon update." }, { status: 400 });
  }

  const result = await withLock("coupons.json", async () => {
    const coupons = await readCoupons();
    const coupon = coupons.find(entry => entry.id === parsed.data.id);
    if (!coupon) return { error: "That coupon no longer exists.", status: 404 };

    const nextType = parsed.data.type ?? coupon.type;
    const nextValue = parsed.data.value ?? coupon.value;
    const nextCap = parsed.data.maxDiscount !== undefined ? parsed.data.maxDiscount : coupon.maxDiscount;
    const nextExpiry = parsed.data.expiresAt !== undefined ? parsed.data.expiresAt : coupon.expiresAt;
    const problem = couponProblems({ type: nextType, value: nextValue, maxDiscount: nextCap, expiresAt: nextExpiry });
    if (problem) return { error: problem, status: 400 };

    if (parsed.data.code && parsed.data.code !== coupon.code) {
      const nextCode = normalizeCode(parsed.data.code);
      if (coupons.some(entry => entry.id !== coupon.id && entry.code === nextCode)) {
        return { error: `Coupon ${nextCode} already exists.`, status: 409 };
      }
      coupon.code = nextCode;
    }
    if (parsed.data.description !== undefined) coupon.description = parsed.data.description;
    if (parsed.data.type !== undefined) coupon.type = parsed.data.type;
    if (parsed.data.value !== undefined) coupon.value = Math.round(parsed.data.value);
    if (parsed.data.minOrder !== undefined) coupon.minOrder = Math.round(parsed.data.minOrder);
    if (parsed.data.maxDiscount !== undefined) {
      coupon.maxDiscount = coupon.type === "PERCENT" && parsed.data.maxDiscount ? Math.round(parsed.data.maxDiscount) : null;
    }
    if (parsed.data.expiresAt !== undefined) coupon.expiresAt = parsed.data.expiresAt;
    if (parsed.data.usageLimit !== undefined) coupon.usageLimit = parsed.data.usageLimit;
    if (parsed.data.active !== undefined) coupon.active = parsed.data.active;

    await writeCoupons(coupons);
    await logActivity(
      admin.email,
      parsed.data.active !== undefined && Object.keys(parsed.data).length === 2
        ? parsed.data.active
          ? "Activated coupon"
          : "Paused coupon"
        : "Updated coupon",
      `${coupon.code}${coupon.active ? "" : " (paused)"}`,
    );
    return { coupon };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export async function DELETE(request: Request) {
  const admin = await requirePermission("marketing");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Coupon id required" }, { status: 400 });

  const result = await withLock("coupons.json", async () => {
    const coupons = await readCoupons();
    const coupon = coupons.find(entry => entry.id === id);
    if (!coupon) return { error: "That coupon no longer exists.", status: 404 };
    // A code that has already been redeemed stays in the record so old orders can
    // be explained; pausing it stops new use.
    if (coupon.used > 0) {
      return { error: `${coupon.code} has already been used ${coupon.used} time${coupon.used === 1 ? "" : "s"}. Pause it instead of deleting.`, status: 409 };
    }
    const next = coupons.filter(entry => entry.id !== id);
    await writeCoupons(next);
    await logActivity(admin.email, "Deleted coupon", coupon.code);
    return { success: true, coupons: next };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
