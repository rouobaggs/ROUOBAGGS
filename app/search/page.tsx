"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Header, Footer, ProductCard, colorHex } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";
import { embeddingFromImage, embeddingFromSrc, similarity, type Embedding } from "@/lib/visual-search";

type VisualProduct = {
  id: number;
  name: string;
  slug: string;
  price: number;
  mrp: number;
  category: string;
  collections: string[];
  colors: string[];
  material: string;
  details: string;
  image: string;
  href: string;
};

type VisualMatch = { score: number; percent: number; product: VisualProduct };
type Status = "idle" | "preparing" | "searching" | "done" | "empty" | "error";
type IndexStatus = { configured: boolean; total: number; indexed: number; pending: number; model: string };

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("load"));
    image.src = src;
  });
}

// Browsers can display HEIC/WebP/PNG but Gemini's inline image input accepts
// JPEG and PNG. Re-encode on the device, capped at 1280px, so uploads are small
// and predictable. If the browser cannot decode the file, the original JPG/PNG
// is sent instead.
async function prepareUpload(file: File, previewUrl: string): Promise<Blob> {
  try {
    const image = await loadImage(previewUrl);
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (blob) return blob;
    throw new Error("encode");
  } catch {
    if (file.type === "image/jpeg" || file.type === "image/png") return file;
    throw new Error("This browser could not read that photo. Try a JPG or PNG.");
  }
}

export default function SearchPage() {
  const { products } = useShopStore();
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [matches, setMatches] = useState<VisualMatch[]>([]);
  const [message, setMessage] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [index, setIndex] = useState<IndexStatus | null>(null);
  const [fallback, setFallback] = useState<{ id: number; score: number }[]>([]);
  const [fallbackBusy, setFallbackBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef("");
  const [currentFile,setCurrentFile] = useState<File | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products.filter(product =>
      [product.name, product.category, product.collection, product.colors.join(" "), product.material, product.sku, product.size]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [query, products]);

  useEffect(() => {
    fetch("/api/visual-index", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data) setIndex(data); })
      .catch(() => {});
  }, []);

  function clearImage() {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setCurrentFile(null);
    setPreview("");
    setMatches([]);
    setFallback([]);
    setStatus("idle");
    setMessage("");
    setErrorCode("");
  }

  async function onFile(file?: File) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setStatus("error");
      setMessage("That photo is over 20 MB. Choose a smaller image.");
      setErrorCode("too_large");
      return;
    }

    clearImage();
    const previewUrl = URL.createObjectURL(file);
    previewRef.current = previewUrl;
    setCurrentFile(file);
    setPreview(previewUrl);
    setStatus("preparing");
    setMessage("Preparing your photo…");

    try {
      const blob = await prepareUpload(file, previewUrl);
      if (blob.size > MAX_UPLOAD_BYTES) throw new Error("The prepared image is still larger than 8 MB.");

      setStatus("searching");
      setMessage("Comparing your photo with the ROUO collection…");

      const form = new FormData();
      form.append("image", blob, "search.jpg");
      const res = await fetch("/api/visual-search", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatus("error");
        setErrorCode(data.code || "request_failed");
        setMessage(data.error || "The search could not be completed. Please try again.");
        return;
      }

      setMatches(data.matches || []);
      setStatus(data.matches?.length ? "done" : "empty");
      setMessage(data.matches?.length ? "" : data.message || "No close match in the current collection.");
      if (data.indexed !== undefined) {
        setIndex(current => current ? { ...current, indexed: data.indexed, pending: data.pending ?? current.pending } : current);
      }
      if (data.pending > 0) {
        setIndex(current => current ? { ...current, pending: data.pending } : current);
      }
    } catch (error) {
      setStatus("error");
      setErrorCode("prepare_failed");
      setMessage(error instanceof Error ? error.message : "We could not read that photo. Please try another.");
    }
  }

  // Honest fallback when the Gemini key has not been configured: the existing
  // on-device colour histogram. It never claims to be AI image understanding.
  async function runFallback() {
    if (!preview) return;
    setFallbackBusy(true);
    setStatus("searching");
    setMessage("Running the on-device colour comparison…");
    try {
      const queryImage = await loadImage(preview);
      const queryEmb: Embedding = embeddingFromImage(queryImage);
      const scored: { id: number; score: number }[] = [];
      for (const product of products) {
        const embedding = await embeddingFromSrc(product.image);
        if (embedding) scored.push({ id: product.id, score: similarity(queryEmb, embedding) });
      }
      scored.sort((a, b) => b.score - a.score);
      setFallback(scored.slice(0, 8));
      setStatus(scored.length ? "done" : "empty");
      setMessage(scored.length ? "" : "The catalogue photos could not be compared in this browser.");
    } catch {
      setStatus("error");
      setMessage("The on-device comparison failed. Try a clearer JPG or PNG.");
    } finally {
      setFallbackBusy(false);
    }
  }

  const hasImage = Boolean(preview);
  // A missing key, a rejected key and a project without a free tier are all
  // "AI is switched off", so each offers the colour-only preview.
  const aiUnavailable = errorCode === "missing_key" || errorCode === "billing" || errorCode === "auth";
  const showVisualResults = !query && (status === "done" || status === "empty");

  return (
    <>
      <Header />
      <main className="search-page">
        <section className="search-panel">
          <p className="eyebrow">SEARCH ROUO</p>
          <h1>Find your perfect bag</h1>
          <div className="text-search">
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search name, category, colour or collection"
              aria-label="Search catalogue"
            />
            <span aria-hidden="true">⌕</span>
          </div>
          {query && <p className="search-count">{results.length} {results.length === 1 ? "result" : "results"}</p>}
        </section>

        {query ? (
          <section className="catalogue search-results">
            <div className="product-grid shop-grid">
              {results.length ? (
                results.map(product => <ProductCard key={product.id} product={product} />)
              ) : (
                <div className="empty-state">
                  <h2>No matches found</h2>
                  <p>Try another name, category, colour or collection.</p>
                  <button className="button" onClick={() => setQuery("")}>Try visual search</button>
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
            <section className="visual-search-panel">
              <p className="eyebrow">VISUAL IMAGE SEARCH</p>
              <h2>Upload an inspiration photo</h2>
              <p className="visual-lede">
                Gemini compares your photo with the product photos using real image embeddings. The upload is used for
                this search and is not saved. You will see the closest designs, their colours and details.
              </p>
              {index && (
                <p className="visual-index-status">
                  {index.configured
                    ? `${index.indexed} of ${index.total} designs indexed${index.pending ? ` · ${index.pending} pending` : ""}`
                    : "AI matching is not configured on this server yet."}
                </p>
              )}

              {hasImage ? (
                <>
                  <div className="image-preview">
                    <img src={preview} alt="Uploaded search preview" />
                    <button onClick={clearImage} aria-label="Remove image">×</button>
                  </div>
                  {(status === "preparing" || status === "searching") && <p role="status" className="visual-status">{message}</p>}
                  {status === "error" && (
                    <div className="visual-error" role="alert">
                      <p>{message}</p>
                      {aiUnavailable ? (
                        <>
                          <button className="button outline" onClick={runFallback} disabled={fallbackBusy}>
                            {fallbackBusy ? "Comparing…" : "Use the colour-only preview instead"}
                          </button>
                          <p className="visual-hint">
                            The colour-only preview runs entirely in your browser and compares dominant colours, not
                            shapes or styles.{" "}
                            {errorCode === "missing_key"
                              ? "Ask the site owner to add GEMINI_API_KEY for true AI matching."
                              : "AI matching stays off until the site owner fixes the Gemini project for this key."}
                          </p>
                        </>
                      ) : (
                        <>
                          {currentFile && (
                            <button className="button outline" onClick={() => onFile(currentFile || undefined)}>
                              Try again
                            </button>
                          )}
                          <p className="visual-hint">
                            If this keeps happening, ask the site owner to check the Gemini key and the product photo
                            URLs in the admin dashboard.
                          </p>
                        </>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <label className="image-upload">
                  <strong>Choose a photo</strong>
                  <span>From gallery or camera · JPG, PNG, WebP or HEIC</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={event => {
                      onFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
            </section>

            {showVisualResults && matches.length > 0 && (
              <section className="visual-results-section">
                <div className="visual-results-heading">
                  <div>
                    <p className="eyebrow">CLOSEST MATCHES</p>
                    <h2>{matches.length} {matches.length === 1 ? "design" : "designs"} from the collection</h2>
                  </div>
                  <button className="button outline" onClick={clearImage}>Search another photo</button>
                </div>
                <div className="visual-results">
                  {matches.map(match => (
                    <article className="visual-result" key={match.product.id}>
                      <Link href={match.product.href} className="visual-result-image">
                        <img src={match.product.image} alt={match.product.name} />
                        <span className="match-score">{match.percent}% visual match</span>
                      </Link>
                      <div className="visual-result-body">
                        <p className="visual-category">{match.product.category} · {match.product.collections.join(" / ")}</p>
                        <h3><Link href={match.product.href}>{match.product.name}</Link></h3>
                        <p className="visual-price">₹{match.product.price.toLocaleString("en-IN")}{match.product.mrp > match.product.price && <s>₹{match.product.mrp.toLocaleString("en-IN")}</s>}</p>
                        <div className="visual-colours" aria-label="Available colours">
                          {match.product.colors.map(colour => (
                            <span key={colour} title={colour}><i style={{ background: colorHex(colour) }} />{colour}</span>
                          ))}
                        </div>
                        <p className="visual-details">{match.product.details}</p>
                        <Link href={match.product.href} className="visual-link">View product →</Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {showVisualResults && matches.length === 0 && fallback.length > 0 && (
              <section className="visual-results-section">
                <div className="visual-results-heading">
                  <div>
                    <p className="eyebrow">COLOUR-ONLY PREVIEW</p>
                    <h2>Closest colours in the collection</h2>
                  </div>
                  <button className="button outline" onClick={clearImage}>Clear</button>
                </div>
                <p className="visual-hint">This preview is not Gemini image matching. It compares dominant colours on your device.</p>
                <div className="product-grid shop-grid">
                  {fallback.map(match => {
                    const product = products.find(entry => entry.id === match.id);
                    if (!product) return null;
                    return (
                      <div key={match.id}>
                        <ProductCard product={product} />
                        <span className="match-score">{match.score}% colour match</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {status === "empty" && matches.length === 0 && fallback.length === 0 && hasImage && (
              <section className="visual-empty" role="status">
                <h2>No close match in the current collection</h2>
                <p>{message || "Try a clearer photo showing the whole product, or search by name."}</p>
                <div className="visual-empty-actions">
                  <button className="button" onClick={clearImage}>Try another photo</button>
                  <button className="button outline" onClick={() => fileRef.current?.click()}>Choose a file</button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
