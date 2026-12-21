import { redirect } from "next/navigation";
import { Header, Footer } from "@/components/Storefront";
import { AccountView, type AccountOrder } from "@/components/AccountView";
import { getSessionUser } from "@/lib/auth";
import { readJson } from "@/lib/server-store";

export const dynamic = "force-dynamic";

type Order = {
  orderNumber?: string;
  status?: string;
  paymentStatus?: string;
  total?: number;
  createdAt?: string;
  customer?: { email?: string };
  items?: { name?: string; quantity?: number; colour?: string }[];
};

export default async function Account() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/account");
  const orders = (await readJson<Order[]>("orders.json", []))
    .filter(order => order.customer?.email?.trim().toLowerCase() === user.email)
    .map<AccountOrder>(order => ({
      orderNumber: order.orderNumber || "—",
      status: order.status || "PROCESSING",
      paymentStatus: order.paymentStatus,
      total: order.total || 0,
      createdAt: order.createdAt,
      items: order.items || [],
    }))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  return <><Header/><AccountView user={{ name: user.name, email: user.email, role: user.role }} orders={orders}/><Footer/></>;
}
