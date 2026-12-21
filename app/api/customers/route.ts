import { NextResponse } from "next/server";
import { findUserByEmail, listUsers, requirePermission, updateUser } from "@/lib/auth";
import { readOrders, type OrderRow } from "@/lib/admin/data";
import { logActivity } from "@/lib/admin/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type CustomerRow = {
  email: string;
  name: string;
  phone: string;
  city: string;
  state: string;
  orders: number;
  paidOrders: number;
  totalSpent: number;
  firstOrderAt: string;
  lastOrderAt: string;
  registered: boolean;
  blocked: boolean;
  userId?: string;
  lastOrderNumber?: string;
};

function buildCustomers(orders: OrderRow[], accounts: Awaited<ReturnType<typeof listUsers>>): CustomerRow[] {
  const registered = new Map(
    accounts
      .filter(user => user.role === "CUSTOMER")
      .map(user => [user.email.trim().toLowerCase(), user]),
  );

  const map = new Map<string, CustomerRow>();
  for (const order of orders) {
    const email = order.customer?.email?.trim().toLowerCase();
    if (!email) continue;
    const existing = map.get(email);
    const date = order.createdAt || new Date().toISOString();
    const paid = order.paymentStatus === "PAID";
    if (existing) {
      existing.orders += 1;
      if (paid) {
        existing.paidOrders += 1;
        existing.totalSpent += order.total || 0;
      }
      if (date < existing.firstOrderAt) existing.firstOrderAt = date;
      if (date > existing.lastOrderAt) {
        existing.lastOrderAt = date;
        existing.lastOrderNumber = order.orderNumber;
      }
      existing.state = existing.state || order.customer?.state || "";
    } else {
      map.set(email, {
        email,
        name: order.customer?.name || "Guest",
        phone: order.customer?.phone || "",
        city: order.customer?.city || "",
        state: order.customer?.state || "",
        orders: 1,
        paidOrders: paid ? 1 : 0,
        totalSpent: paid ? order.total || 0 : 0,
        firstOrderAt: date,
        lastOrderAt: date,
        registered: false,
        blocked: false,
        lastOrderNumber: order.orderNumber,
      });
    }
  }

  for (const account of accounts) {
    if (account.role !== "CUSTOMER") continue;
    const email = account.email.trim().toLowerCase();
    const existing = map.get(email);
    if (existing) {
      existing.registered = true;
      existing.blocked = Boolean(account.blocked);
      existing.userId = account.id;
      existing.name = existing.name === "Guest" ? account.name : existing.name;
      continue;
    }
    map.set(email, {
      email,
      name: account.name || "Guest",
      phone: "",
      city: "",
      state: "",
      orders: 0,
      paidOrders: 0,
      totalSpent: 0,
      firstOrderAt: account.createdAt || "",
      lastOrderAt: account.createdAt || "",
      registered: true,
      blocked: Boolean(account.blocked),
      userId: account.id,
    });
  }

  // Keep guest emails discoverable in the "registered" flag even when an admin
  // account shares the address (it cannot, but defensive).
  for (const row of map.values()) {
    if (registered.has(row.email) && !row.userId) {
      const account = registered.get(row.email)!;
      row.registered = true;
      row.blocked = Boolean(account.blocked);
      row.userId = account.id;
    }
  }

  return [...map.values()].sort((a, b) => b.totalSpent - a.totalSpent || a.name.localeCompare(b.name));
}

export async function GET(request: Request) {
  if (!(await requirePermission("customers"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const [orders, accounts] = await Promise.all([readOrders(), listUsers()]);
  const customers = buildCustomers(orders, accounts);

  const email = new URL(request.url).searchParams.get("email")?.trim().toLowerCase();
  if (email) {
    const customer = customers.find(row => row.email === email);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    const history = orders
      .filter(order => order.customer?.email?.trim().toLowerCase() === email)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    return NextResponse.json({ customer, orders: history });
  }

  return NextResponse.json({
    customers,
    total: customers.length,
    repeatCustomers: customers.filter(customer => customer.orders > 1).length,
    totalRevenue: customers.reduce((sum, customer) => sum + customer.totalSpent, 0),
    registered: customers.filter(customer => customer.registered).length,
    blocked: customers.filter(customer => customer.blocked).length,
  });
}

export async function PATCH(request: Request) {
  const admin = await requirePermission("customers");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { email?: string; blocked?: boolean } | null;
  const email = body?.email?.trim().toLowerCase();
  if (!email || typeof body?.blocked !== "boolean") {
    return NextResponse.json({ error: "Customer email and blocked state are required." }, { status: 400 });
  }

  const user = await findUserByEmail(email);
  if (!user) {
    return NextResponse.json(
      { error: "This customer checked out as a guest and has no account to block." },
      { status: 400 },
    );
  }
  if (user.role !== "CUSTOMER") {
    return NextResponse.json({ error: "Admin accounts are managed in Settings & Security." }, { status: 400 });
  }

  const result = await updateUser(email, { blocked: Boolean(body.blocked) });
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status || 400 });

  await logActivity(
    admin.email,
    body.blocked ? "Blocked customer" : "Unblocked customer",
    `${user.name} (${user.email})`,
  );
  return NextResponse.json({ customer: result.user, orders: [] });
}
