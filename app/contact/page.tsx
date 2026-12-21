"use client";

import { useState } from "react";
import { Header, Footer } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";

type FieldErrors = Record<string, string[] | undefined>;
const subjects = ["Order support", "Product question", "Returns & exchanges", "Wholesale", "Something else"];

export default function Contact() {
  const { settings } = useShopStore();
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending"); setErrors({}); setMessage("");
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      email: String(form.get("email") || ""),
      phone: String(form.get("phone") || ""),
      subject: String(form.get("subject") || ""),
      message: String(form.get("message") || ""),
      website: String(form.get("website") || ""),
    };
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setErrors(data.fields || {});
        setMessage(data.error || "Your message could not be sent. Please try again.");
        return;
      }
      setStatus("sent");
      setReference(data.reference || "");
      setMessage(data.message);
      event.currentTarget.reset();
    } catch {
      setStatus("error");
      setMessage("We could not reach the server. Check your connection and try again.");
    }
  }

  return <><Header/><main className="inner-page contact-page">
    <p className="eyebrow">WE ARE HERE TO HELP</p>
    <h1>Contact ROUO</h1>
    <p className="contact-lede">Questions about an order, a design or your account? Send us a note — we reply within one business day.</p>
    <div className="contact-layout">
      <form className="contact-form" onSubmit={submit} noValidate>
        <div className="contact-grid">
          <label>Name *<input name="name" required minLength={2} maxLength={80} autoComplete="name" aria-invalid={Boolean(errors.name)} placeholder="Your full name"/>{errors.name && <span className="field-error">{errors.name[0]}</span>}</label>
          <label>Email *<input name="email" type="email" required maxLength={160} autoComplete="email" aria-invalid={Boolean(errors.email)} placeholder="you@example.com"/>{errors.email && <span className="field-error">{errors.email[0]}</span>}</label>
          <label>Phone (optional)<input name="phone" inputMode="tel" maxLength={20} autoComplete="tel" placeholder="+91"/>{errors.phone && <span className="field-error">{errors.phone[0]}</span>}</label>
          <label>Subject *<select name="subject" required defaultValue="Order support">{subjects.map(s => <option key={s}>{s}</option>)}</select>{errors.subject && <span className="field-error">{errors.subject[0]}</span>}</label>
        </div>
        <label>Message *<textarea name="message" required minLength={10} maxLength={2000} rows={6} aria-invalid={Boolean(errors.message)} placeholder="Tell us how we can help"/>{errors.message && <span className="field-error">{errors.message[0]}</span>}</label>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="honeypot" aria-hidden="true"/>
        <button className="button dark-button contact-submit" type="submit" disabled={status === "sending"}>{status === "sending" ? "Sending…" : "Send message"}</button>
        {message && <div role={status === "error" ? "alert" : "status"} className={status === "error" ? "form-message" : "form-success"}>{message}{reference && <><br/><small>Reference: {reference}</small></>}</div>}
      </form>
      <aside className="contact-aside">
        <h2>Customer care</h2>
        <p><strong>Email</strong><br/><a href={`mailto:${settings.contact.email}`}>{settings.contact.email}</a>{settings.contact.phone&&<><br/><small>{settings.contact.phone}</small></>}{settings.contact.address&&<><br/><small>{settings.contact.address}</small></>}</p>
        <p><strong>Hours</strong><br/>{settings.contact.hours}</p>
        <p><strong>Order help</strong><br/>Have your order number ready, or <a href="/tracking">track your order</a>.</p>
        <p><strong>Returns</strong><br/>7-day returns on unused pieces — see our <a href="/shipping">shipping & returns policy</a>.</p>
      </aside>
    </div>
  </main><Footer/></>;
}
