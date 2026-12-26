"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/catalog";
import { useShopStore } from "@/lib/shop-store";

// Floating ROUO shopping assistant. Rendered in the root layout so it is
// available on every storefront page, and hidden on admin and login screens.
// Every product card it shows is a real catalogue product returned by
// /api/chat (the backend never trusts model-invented products).

type ChatProduct = {
  id: number;
  name: string;
  slug: string;
  price: number;
  mrp: number;
  category: string;
  collection: string;
  colors: string[];
  material: string;
  inStock: boolean;
  image: string;
  href: string;
};

type Turn = { role: "user" | "assistant"; text: string; image?: string; products?: ChatProduct[]; offline?: boolean; error?: boolean };

const QUICK_PROMPTS: { label: string; prompt: string; icon: ReactNode }[] = [
  {
    label: "Match a bag to my outfit",
    prompt: "Match a bag to my outfit",
    icon: (
      <>
        <path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4v-10Z" />
        <circle cx="12" cy="13.2" r="3.2" />
      </>
    ),
  },
  {
    label: "Everyday tote under ₹2,000",
    prompt: "Everyday tote under ₹2,000",
    icon: (
      <>
        <path d="M5.4 8.4h13.2L19.7 20H4.3L5.4 8.4Z" />
        <path d="M9 8.4V7a3 3 0 0 1 6 0v1.4" />
      </>
    ),
  },
  {
    label: "Party clutch recommendations",
    prompt: "Party clutch recommendations",
    icon: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />,
  },
  {
    label: "What's new this season?",
    prompt: "What's new this season?",
    icon: (
      <>
        <path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M17.7 6.3l-2.1 2.1M8.4 15.6l-2.1 2.1" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
  },
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Shrink a photo on the device (max edge 1024px, JPEG) so uploads are small and
// fit comfortably in a chat request. Falls back to the original for JPG/PNG/WebP.
async function fileToDataUrl(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    throw new Error("Use a JPG, PNG or WebP photo.");
  }
  if (file.size > 20 * 1024 * 1024) throw new Error("That photo is over 20 MB. Choose a smaller image.");

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("load"));
      element.src = objectUrl;
    });
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    if (dataUrl.length > MAX_IMAGE_BYTES * 1.34) throw new Error("That photo is still larger than 5 MB after resizing. Choose a smaller image.");
    return dataUrl;
  } catch (error) {
    if (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") {
      const original = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("read"));
        reader.readAsDataURL(file);
      });
      if (original.length > MAX_IMAGE_BYTES * 1.34) throw new Error("That photo is larger than 5 MB. Choose a smaller image.");
      return original;
    }
    throw new Error(error instanceof Error && error.message === "load" ? "That photo could not be read. Try another image." : error instanceof Error ? error.message : "That photo could not be read.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function ProductMini({ product, onAdd, added }: { product: ChatProduct; onAdd: () => void; added: boolean }) {
  return (
    <article className="chat-product">
      <Link href={product.href} className="chat-product-image" onClick={event => event.stopPropagation()}>
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.name} loading="lazy" />
        ) : (
          <span className="chat-product-placeholder" aria-hidden="true">
            ROUO
          </span>
        )}
      </Link>
      <div className="chat-product-info">
        <p className="chat-product-category">
          {product.collection} · {product.category}
        </p>
        <Link href={product.href} className="chat-product-name">
          {product.name}
        </Link>
        <p className="chat-product-price">
          {money(product.price)}
          {product.mrp > product.price ? <s>{money(product.mrp)}</s> : null}
        </p>
        <div className="chat-product-actions">
          <button type="button" className={`chat-product-add${added ? " is-added" : ""}`} onClick={onAdd} disabled={!product.inStock}>
            {!product.inStock ? "Sold Out" : added ? "Added to bag" : "Add to Cart"}
          </button>
          <Link href={product.href} className="chat-product-view" onClick={event => event.stopPropagation()}>
            View
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function StorefrontChat() {
  const pathname = usePathname() || "/";
  const hidden = pathname.startsWith("/admin") || pathname.startsWith("/login");
  const { products, addToCart, settings } = useShopStore();
  const logo = settings.logo || "";

  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timers.current.forEach(id => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [turns, busy, open]);

  // Escape closes the panel; on pointer devices the message field is focused
  // when the panel opens (phones skip this so the keyboard does not cover it).
  useEffect(() => {
    if (!open) return;
    if (window.matchMedia("(min-width: 700px)").matches) inputRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function resetChat() {
    setTurns([]);
    setNotice("");
    setPendingImage(null);
  }

  async function send(text: string, imageDataUrl?: string) {
    const message = text.trim();
    if ((!message && !imageDataUrl) || busy) return;

    const history = turns
      .filter(turn => !turn.error)
      .slice(-8)
      .map(turn => ({ role: turn.role, text: turn.text.slice(0, 1000) }));

    setTurns(current => [...current, { role: "user", text: message || "Here is a photo of my outfit.", image: imageDataUrl }]);
    setInput("");
    setPendingImage(null);
    setNotice("");
    setBusy(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, ...(imageDataUrl ? { image: imageDataUrl } : {}), history }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTurns(current => [...current, { role: "assistant", text: data.error || "The assistant could not answer just now. Please try again.", error: true }]);
        return;
      }
      if (data.configured === false) setOffline(true);
      setTurns(current => [
        ...current,
        {
          role: "assistant",
          text: data.reply || "Here are a few pieces from the ROUO collection.",
          products: Array.isArray(data.products) ? data.products : [],
          offline: data.mode === "offline",
        },
      ]);
    } catch {
      setTurns(current => [...current, { role: "assistant", text: "Could not reach the ROUO assistant. Check your connection and try again.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function onPickImage(file?: File) {
    if (!file) return;
    setNotice("");
    try {
      const dataUrl = await fileToDataUrl(file);
      setPendingImage({ dataUrl, name: file.name });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That photo could not be read.");
    }
  }

  function add(product: ChatProduct) {
    const match = products.find(entry => entry.id === product.id);
    addToCart(product.id, match?.colors?.[0] || product.colors[0] || "", 1);
    setAdded(current => (current.includes(product.id) ? current : [...current, product.id]));
    const timer = window.setTimeout(() => setAdded(current => current.filter(id => id !== product.id)), 2200);
    timers.current.push(timer);
  }

  if (hidden) return null;

  const prompts = turns.length === 0 ? QUICK_PROMPTS : QUICK_PROMPTS.slice(1, 3);

  return (
    <div className={`rouo-chat${open ? " is-open" : ""}`}>
      {open && (
        <section className="chat-panel" role="dialog" aria-label="ROUO shopping assistant">
          <header className="chat-head">
            <span className={logo ? "chat-head-mark has-logo" : "chat-head-mark"} aria-hidden="true">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" />
              ) : (
                "R"
              )}
            </span>
            <div className="chat-head-copy">
              <strong>ROUO Assistant</strong>
              <span className="chat-status">
                <i className={offline ? "is-offline" : ""} aria-hidden="true" />
                {offline ? "Offline · catalogue matches only" : "Online · styling from the live collection"}
              </span>
            </div>
            <div className="chat-head-tools">
              {turns.length > 0 && (
                <button
                  type="button"
                  className="chat-icon-button"
                  aria-label="Start a new conversation"
                  title="New conversation"
                  onClick={resetChat}
                  disabled={busy}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 12a8 8 0 1 1 2.6 5.9" />
                    <path d="M4 19v-4h4" />
                  </svg>
                </button>
              )}
              <button type="button" className="chat-icon-button" aria-label="Minimise assistant" title="Minimise" onClick={() => setOpen(false)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 12h14" />
                </svg>
              </button>
            </div>
          </header>

          <div className="chat-messages" ref={listRef} aria-live="polite">
            {turns.length === 0 && (
              <div className="chat-welcome">
                <p className="eyebrow">PERSONAL STYLING</p>
                <p className="chat-welcome-title">Hello — lovely to see you.</p>
                <p>
                  Tell me the occasion, a budget or a colour, or share a photo of your outfit and I&apos;ll suggest pieces from the live ROUO
                  collection that pair beautifully.
                </p>
              </div>
            )}
            {turns.map((turn, index) => {
              const pairedWithPhoto = index > 0 && Boolean(turns[index - 1]?.image);
              return (
              <div key={index} className={`chat-turn chat-turn-${turn.role}${turn.error ? " is-error" : ""}`}>
                {turn.role === "assistant" && (
                  <span className={logo ? "chat-avatar has-logo" : "chat-avatar"} aria-hidden="true">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logo} alt="" />
                    ) : (
                      "R"
                    )}
                  </span>
                )}
                <div className="chat-turn-body">
                  <div className="chat-bubble">
                    {turn.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={turn.image} alt="Outfit shared in chat" className="chat-turn-image" />
                    )}
                    <p>{turn.text}</p>
                  </div>
                  {turn.role === "assistant" && turn.products && turn.products.length > 0 && (
                    <div className="chat-products-wrap">
                      <p className="chat-products-title">
                        {pairedWithPhoto ? "Pairs beautifully with your outfit" : "Handpicked for you"}
                      </p>
                      <div className="chat-products">
                        {turn.products.map(product => (
                          <ProductMini key={product.id} product={product} added={added.includes(product.id)} onAdd={() => add(product)} />
                        ))}
                      </div>
                    </div>
                  )}
                  {turn.role === "assistant" && turn.offline && !turn.error && (
                    <p className="chat-meta">
                      {offline ? "Offline catalogue match — AI stylist not connected yet." : "Quick catalogue match."}
                    </p>
                  )}
                </div>
              </div>
              );
            })}
            {busy && (
              <div className="chat-turn chat-turn-assistant" role="status" aria-label="Assistant is styling your edit">
                <span className={logo ? "chat-avatar has-logo" : "chat-avatar"} aria-hidden="true">
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" />
                  ) : (
                    "R"
                  )}
                </span>
                <div className="chat-turn-body">
                  <div className="chat-bubble chat-typing">
                    <span className="typing-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <em>Styling your edit…</em>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="chat-quick">
            {prompts.map(item => (
              <button key={item.label} type="button" onClick={() => void send(item.prompt)} disabled={busy}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {item.icon}
                </svg>
                {item.label}
              </button>
            ))}
          </div>

          <div className="chat-compose-wrap">
            {notice && (
              <p className="chat-notice" role="alert">
                {notice}
              </p>
            )}

            {pendingImage && (
              <div className="chat-attachment">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pendingImage.dataUrl} alt="Photo ready to send" />
                <span>
                  <strong>Outfit photo ready</strong>
                  {pendingImage.name}
                </span>
                <button type="button" aria-label="Remove attached photo" onClick={() => setPendingImage(null)}>
                  ×
                </button>
              </div>
            )}

            <form
              className="chat-compose"
              onSubmit={event => {
                event.preventDefault();
                void send(input, pendingImage?.dataUrl);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={event => {
                  void onPickImage(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                className="chat-icon-button chat-attach"
                aria-label="Attach an outfit photo"
                title="Attach an outfit photo"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
              >
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4v-10Z" />
                  <circle cx="12" cy="13.2" r="3.2" />
                </svg>
              </button>
              <input
                ref={inputRef}
                className="chat-input"
                value={input}
                onChange={event => setInput(event.target.value)}
                placeholder="Ask about a bag, budget or occasion…"
                aria-label="Message the ROUO assistant"
                maxLength={1200}
                disabled={busy}
              />
              <button type="submit" className="chat-send" aria-label="Send message" disabled={busy || (!input.trim() && !pendingImage)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              </button>
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        className="chat-launcher"
        aria-label={open ? "Close ROUO assistant" : "Open ROUO assistant"}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        {open ? (
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <>
            <span className={logo ? "chat-launcher-mark has-logo" : "chat-launcher-mark"} aria-hidden="true">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" />
              ) : (
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 5.5h16v11H10l-4.5 3.5v-3.5H4z" />
                  <path d="M8 10.5h8M8 13.5h5" />
                </svg>
              )}
            </span>
            <span className="chat-launcher-label">
              <small>Styling help</small>
              Ask ROUO
            </span>
          </>
        )}
      </button>
    </div>
  );
}
