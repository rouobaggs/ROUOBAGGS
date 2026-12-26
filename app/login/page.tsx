import type { Metadata } from "next";
import { Header, Footer } from "@/components/Storefront";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in — ROUO",
  description: "Sign in to your ROUO account to see your orders, wishlist and check out faster.",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const portal = query.portal === "admin" ? "admin" : "customer";
  const next = typeof query.next === "string" ? query.next : undefined;

  return (
    <>
      <Header />
      <main className="login-page">
        <LoginForm initialPortal={portal} next={next} />
      </main>
      <Footer />
    </>
  );
}
