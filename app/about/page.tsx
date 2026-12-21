import { Header, Footer } from "@/components/Storefront";
import { readSettings } from "@/lib/admin/store";

export const dynamic = "force-dynamic";

export default async function About() {
  const settings = await readSettings();
  return (
    <>
      <Header />
      <main className="inner-page" style={{ paddingTop: 100, paddingBottom: 100 }}>
        <p className="eyebrow">THE ROUO STORY</p>
        <h1 style={{ maxWidth: 800, margin: "0 auto" }}>Thoughtful design for every chapter.</h1>
        <p style={{ maxWidth: 650, margin: "30px auto", lineHeight: 1.8, color: "#786b64" }}>{settings.about}</p>
        <p style={{ maxWidth: 650, margin: "0 auto", lineHeight: 1.8, color: "#786b64" }}>
          Questions, styling advice or help with an order? Write to{" "}
          <a href={`mailto:${settings.contact.email}`} style={{ textDecoration: "underline" }}>
            {settings.contact.email}
          </a>
          .
        </p>
      </main>
      <Footer />
    </>
  );
}
