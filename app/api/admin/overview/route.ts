import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { readAllProducts, readOrders, readMessages } from "@/lib/admin/data";
import { financeSummary } from "@/lib/admin/finance";
import { readSellers, readSettings, readSearchLogs } from "@/lib/admin/store";
import { visibleProducts } from "@/lib/filter-products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const label = (date: Date, withYear = false) =>
  date.toLocaleDateString("en-IN", withYear ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });

function bucket(dates: { at: number; revenue: number }[], start: number, size: number, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const from = start - (count - 1 - index) * size;
    const to = from + size;
    const rows = dates.filter(row => row.at >= from && row.at < to);
    return {
      label: label(new Date(from + size / 2), size > 27 * DAY),
      revenue: rows.reduce((sum, row) => sum + row.revenue, 0),
      orders: rows.length,
    };
  });
}

export async function GET() {
  if (!(await requirePermission("dashboard"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const [orders, allProducts, messages, sellers, settings, searchLogs] = await Promise.all([
    readOrders(),
    readAllProducts(),
    readMessages(),
    readSellers(),
    readSettings(),
    readSearchLogs(),
  ]);
  const { listUsers } = await import("@/lib/auth");
  const users = await listUsers();

  const paid = orders.filter(order => order.paymentStatus === "PAID");
  // Refunds are subtracted once, from money that was actually collected.
  const ledger = financeSummary(orders, settings.payments.commissionPercent);
  const refunds = ledger.refunded;
  const gross = ledger.collected;
  const revenue = ledger.net;
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1).getTime();

  const paidDates = paid.map(order => ({
    at: new Date(order.paidAt || order.createdAt || now).getTime(),
    revenue: order.total || 0,
  }));

  const seriesStart = todayStart.getTime() + DAY - 14 * DAY;
  const daily = bucket(paidDates, seriesStart, DAY, 14);
  const weekly = bucket(paidDates, todayStart.getTime() + 7 * DAY - 8 * 7 * DAY, 7 * DAY, 8);
  const monthly = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(todayStart.getFullYear(), todayStart.getMonth() - (5 - index), 1);
    const from = date.getTime();
    const to = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
    const rows = paidDates.filter(row => row.at >= from && row.at < to);
    return {
      label: label(date, true),
      revenue: rows.reduce((sum, row) => sum + row.revenue, 0),
      orders: rows.length,
    };
  });

  const customerEmails = new Set<string>();
  for (const order of orders) {
    const email = order.customer?.email?.trim().toLowerCase();
    if (email) customerEmails.add(email);
  }
  for (const user of users) if (user.role === "CUSTOMER") customerEmails.add(user.email);

  const productMap = new Map(allProducts.map(product => [product.id, product]));
  const sold = new Map<string, { name: string; units: number; revenue: number }>();
  for (const order of paid) {
    for (const item of order.items || []) {
      const key = item.productId ? String(item.productId) : item.name;
      const row = sold.get(key) || { name: item.name, units: 0, revenue: 0 };
      row.units += item.quantity;
      row.revenue += (item.unitPrice || 0) * item.quantity;
      sold.set(key, row);
    }
  }
  const topProducts = [...sold.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);

  const categorySales = new Map<string, number>();
  for (const order of paid) {
    for (const item of order.items || []) {
      const category = item.productId ? productMap.get(item.productId)?.category : undefined;
      if (category) categorySales.set(category, (categorySales.get(category) || 0) + (item.unitPrice || 0) * item.quantity);
    }
  }
  const categorySplit =
    categorySales.size > 0
      ? [...categorySales.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
      : Object.entries(
          visibleProducts(allProducts).reduce<Record<string, number>>((acc, product) => {
            acc[product.category] = (acc[product.category] || 0) + 1;
            return acc;
          }, {}),
        )
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value);

  const lowStock = allProducts
    .filter(product => product.active !== false && product.stock <= 5)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 8)
    .map(product => ({ id: product.id, name: product.name, stock: product.stock, category: product.category }));

  const pendingOrders = orders.filter(order =>
    ["AWAITING_PAYMENT", "CONFIRMED", "PROCESSING", "PACKED"].includes(order.status),
  ).length;

  const recentOrders = [...orders]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 6);

  const recentCustomers = users
    .filter(user => user.role === "CUSTOMER")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)
    .map(user => ({ name: user.name, email: user.email, createdAt: user.createdAt }));

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    stats: {
      revenue,
      gross,
      refunds,
      orders: orders.length,
      paidOrders: paid.length,
      pendingOrders,
      customers: customerEmails.size,
      products: allProducts.length,
      liveProducts: visibleProducts(allProducts).length,
      sellers: sellers.length,
      pendingSellers: sellers.filter(seller => seller.status === "PENDING").length,
      lowStock: allProducts.filter(product => product.active !== false && product.stock <= 5).length,
      outOfStock: allProducts.filter(product => product.stock === 0).length,
      openMessages: messages.filter(message => message.status === "NEW").length,
      averageOrder: ledger.averageOrder,
      revenueToday: paidDates.filter(row => row.at >= todayStart.getTime()).reduce((sum, row) => sum + row.revenue, 0),
      revenueMonth: paidDates.filter(row => row.at >= monthStart).reduce((sum, row) => sum + row.revenue, 0),
      commission: ledger.commission,
      searchCount: searchLogs.length,
      searchToday: searchLogs.filter(log => new Date(log.at).getTime() >= todayStart.getTime()).length,
    },
    series: { daily, weekly, monthly },
    recentOrders,
    recentCustomers,
    topProducts,
    categorySplit,
    lowStock,
    search: {
      // Visual search runs on the local engine, so it is always available.
    configured: true,
      threshold: settings.imageSearch.threshold,
      recent: searchLogs.slice(0, 5),
    },
  });
}
