"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Header, Footer, ProductCard, colorHex } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";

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
type Detection = { detector: string; used: boolean; label: string | null; confidence: number | null; box: { left: number; top: number; width: number; height: number } | null; note: string | null };
type Status = "idle" | "preparing" | "searching" | "done" | "empty" | "error";
type IndexStatus = { total: number; indexed: number; pending: number; model: string };

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("load"));
    image.src = src;
  });
}

// Re-encode on the device, capped at 1280px, so uploads are small and predictable.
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
    if (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") return file;
    throw new Error("This browser could not read that photo. Try a JPG, PNG or WebP photo.");
  }
}

export default function SearchPage() {
  const { products } = useShopStore();
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [matches, setMatches] = useState<VisualMatch[]>([]);
  const [message, setMessage] = useState("");
  const [index, setIndex] = useState<IndexStatus | null>(null);
  const [detection, setDetection] = useState<Detection | null>(null);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef("");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(product => product.active !== false)
      .filter(product =>
        [product.name, product.category, product.collection, (product.collections || []).join(" "), product.colors.join(" "), product.material, product.sku, product.size]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
  }, [query, products]);

  useEffect(() => {
    fetch("/api/visual-index", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data) setIndex({ total: data.total, indexed: data.indexed, pending: data.pending, model: data.model });
      })
      .catch(() => {});
  }, []);

  function clearImage() {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setCurrentFile(null);
    setPreview("");
    setMatches([]);
    setDetection(null);
    setStatus("idle");
    setMessage("");
  }

  async function onFile(file?: File) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setStatus("error");
      setMessage("That file is not an image. Choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setStatus("error");
      setMessage("That photo is over 20 MB. Choose a smaller image.");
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
      setMessage("Looking for the bag, then comparing it with the ROUO collection…");

      const form = new FormData();
      form.append("image", blob, "search.jpg");
      const res = await fetch("/api/visual-search", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatus("error");
        setMessage(data.error || "The search could not be completed. Please try again.");
        return;
      }

      setMatches(data.matches || []);
      setDetection(data.detection || null);
      setStatus(data.matches?.length ? "done" : "empty");
      setMessage(data.matches?.length ? "" : data.message || "No close match in the current collection. Try another photo or search by name.");
      if (data.indexed !== undefined || data.pending !== undefined) {
        setIndex(current => ({
          total: current?.total ?? data.indexed + (data.pending ?? 0),
          indexed: data.indexed ?? current?.indexed ?? 0,
          pending: data.pending ?? current?.pending ?? 0,
          model: data.model || current?.model || "local",
        }));
      }
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "We could not read that photo. Please try another.");
    }
  }

  const hasImage = Boolean(preview);
  const busy = status === "preparing" || status === "searching";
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
            <button
              type="button"
              className="text-search-camera"
              aria-label="Search with a photo"
              title="Search with a photo"
              onClick={() => {
                setQuery("");
                fileRef.current?.click();
              }}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4z" />
                <circle cx="12" cy="13.2" r="3.2" />
              </svg>
            </button>
          </div>
          {query && <p className="search-count">{results.length} {results.length === 1 ? "result" : "results"}</p>}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            capture="environment"
            hidden
            onChange={event => {
              void onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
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
                Our visual search runs entirely on the ROUO server. It finds the bag in your photo, then compares its
                shape, colour and structure with the collection. Your upload is used for this search only and is not saved.
              </p>
              {index && (
                <p className="visual-index-status">
                  {index.total > 0 ? `${index.indexed} of ${index.total} designs indexed${index.pending ? ` · ${index.pending} pending` : ""}` : "Indexing the collection…"}
                </p>
              )}

              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                capture="environment"
                hidden
                onChange={event => {
                  void onFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />

              {hasImage ? (
                <>
                  <div className={`image-preview${busy ? " is-scanning" : ""}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={preview} alt="Uploaded search preview" />
                    {detection?.used && detection.box && !busy ? (
                      <span
                        className="detect-box"
                        style={{
                          left: `${detection.box.left * 100}%`,
                          top: `${detection.box.top * 100}%`,
                          width: `${detection.box.width * 100}%`,
                          height: `${detection.box.height * 100}%`,
                        }}
                      >
                        <em>{detection.label}{detection.confidence ? ` · ${Math.round(detection.confidence * 100)}%` : ""}</em>
                      </span>
                    ) : null}
                    {busy ? <span className="scan-line" aria-hidden="true" /> : null}
                    <button onClick={clearImage} aria-label="Remove image" type="button">×</button>
                  </div>
                  {busy && (
                    <p role="status" className="visual-status">
                      <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span> {message}
                    </p>
                  )}
                  {status === "error" && (
                    <div className="visual-error" role="alert">
                      <p>{message}</p>
                      {currentFile && (
                        <button className="button outline" onClick={() => void onFile(currentFile)}>
                          Try again
                        </button>
                      )}
                    </div>
                  )}
                  {detection?.used && !busy && status === "done" ? (
                    <p className="visual-hint">
                      Matched on the {detection.label || "bag"} found in your photo{detection.confidence ? ` (${Math.round(detection.confidence * 100)}% detection confidence)` : ""}.
                    </p>
                  ) : null}
                </>
              ) : (
                <label
                  className={`image-upload${dragging ? " is-dragging" : ""}`}
                  onDragOver={event => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={event => {
                    event.preventDefault();
                    setDragging(false);
                    void onFile(event.dataTransfer.files?.[0]);
                  }}
                >
                  <strong>Choose a photo</strong>
                  <span>Drop it here, or click to browse · JPG, PNG, WebP or HEIC</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    hidden
                    onChange={event => {
                      void onFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
            </section>

            {busy && (
              <section className="visual-results-section" aria-hidden="true">
                <div className="visual-results">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div className="visual-result skeleton-card" key={i}>
                      <div className="skeleton skeleton-image" />
                      <div className="visual-result-body">
                        <div className="skeleton skeleton-line" style={{ width: "45%" }} />
                        <div className="skeleton skeleton-line" style={{ width: "80%", height: 20 }} />
                        <div className="skeleton skeleton-line" style={{ width: "35%" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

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
                        {/* eslint-disable-next-line @next/next/no-img-element */}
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
                <p className="visual-hint">
                  Similarity is based on colour, shape and structure. Results are a guide — open a design to see its colours, size and details.
                </p>
              </section>
            )}

            {status === "empty" && matches.length === 0 && hasImage && (
              <section className="visual-empty" role="status">
                <h2>No close match in the current collection</h2>
                <p>{message || "Try a clearer photo showing the whole bag, or search by name."}</p>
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
