"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type AccountOrder = {
  orderNumber: string;
  status: string;
  paymentStatus?: string;
  total?: number;
  createdAt?: string;
  items?: { name?: string; quantity?: number; colour?: string }[];
};

export function AccountView({ user, orders }: { user: { name: string; email: string; role: string }; orders: AccountOrder[] }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    router.push("/");
    router.refresh();
  }

  return (
    <main className="account-page">
      <p className="eyebrow">MY ROUO</p>
      <h1>Hello, {user.name.split(" ")[0] || user.name}</h1>
      <div className="account-grid">
        <section><h2>Account details</h2><p>{user.email}</p><p className="checkout-note">Signed in as {user.role === "ADMIN" ? "an administrator" : "a customer"}.</p>{user.role === "ADMIN" && <Link href="/admin" className="button outline">Open admin dashboard</Link>}</section>
        <section><h2>Saved addresses</h2><p className="checkout-note">Addresses are captured at checkout. Saved address book is not enabled yet.</p></section>
        <section><h2>Order history</h2>{orders.length === 0 ? <p className="checkout-note">No orders placed with this email yet.</p> : <ul className="account-orders">{orders.map(order => <li key={order.orderNumber}><strong>{order.orderNumber}</strong><p>{order.items?.map(item => `${item.name} ×${item.quantity}${item.colour ? ` (${item.colour})` : ""}`).join(", ") || "Order"}</p><p className="checkout-note">{order.createdAt ? new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable"} · {order.status} · ₹{(order.total || 0).toLocaleString("en-IN")}</p></li>)}</ul>}</section>
      </div>
      <div className="account-actions"><button className="button" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button><Link href="/shop" className="button outline">Continue shopping</Link></div>
    </main>
  );
}
