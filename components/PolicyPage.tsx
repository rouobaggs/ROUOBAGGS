import Link from "next/link";
import type { ReactNode } from "react";
import { Footer, Header } from "@/components/Storefront";
import { readSettings } from "@/lib/admin/store";

// Shared layout for ROUO's compliance pages. Copy is rendered on the server
// from data/settings.json so contact details always match the store's own
// contact page.

export type PolicySection = { id: string; title: string; body: ReactNode };

const POLICIES: { href: string; label: string }[] = [
  { href: "/shipping-policy", label: "Shipping Policy" },
  { href: "/refund-policy", label: "Returns & Refund Policy" },
  { href: "/privacy-policy", label: "Privacy Policy" },
  { href: "/terms-and-conditions", label: "Terms & Conditions" },
  { href: "/contact", label: "Contact Us" },
];

export default async function PolicyPage({
  eyebrow,
  title,
  summary,
  updated,
  current,
  sections,
}: {
  eyebrow: string;
  title: string;
  summary: string;
  updated: string;
  /** Href of the current page, used to leave it out of the related links. */
  current: string;
  sections: PolicySection[];
}) {
  const settings = await readSettings();
  const contact = settings.contact || { email: "hello@rouo.com", phone: "", address: "", hours: "" };
  const related = POLICIES.filter(entry => entry.href !== current);

  return (
    <>
      <Header />
      <main className="policy-page">
        <header className="policy-head">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{summary}</p>
          <p className="policy-meta">Last updated: {updated}</p>
        </header>

        <div className="policy-layout">
          <article className="policy-body">
            {sections.map(section => (
              <section key={section.id} id={section.id}>
                <h2>{section.title}</h2>
                {section.body}
              </section>
            ))}
          </article>

          <aside className="policy-aside" aria-label="On this page">
            <h2>On this page</h2>
            {sections.map(section => (
              <a key={section.id} href={`#${section.id}`}>{section.title}</a>
            ))}
            <div className="policy-related">
              <h2>Policies</h2>
              {related.map(entry => (
                <Link key={entry.href} href={entry.href}>{entry.label}</Link>
              ))}
            </div>
          </aside>
        </div>

        <div className="policy-contact-card">
          <p>
            Questions about this policy? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>
            {contact.hours ? ` · ${contact.hours}` : ""}. We reply within one business day.
          </p>
          <Link href="/contact" className="button">Contact us</Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
