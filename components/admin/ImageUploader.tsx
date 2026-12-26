"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/admin/ui";

// Direct device upload for product photography.
//  - Drag & drop or click to browse (JPG / PNG / WebP, up to 12 MB per source file)
//  - Converts and compresses to WebP on the device (longest edge 1600px) before upload
//  - Uploads through the authenticated /api/admin/uploads route with live progress
//  - Emits the ordered URL list; the first URL is the primary (cover) image
//  - Removing a stored photo also deletes the object from Supabase Storage

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const ACCEPT_ATTR = "image/jpeg,image/png,image/webp";
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 1600;

type Pending = {
  id: string;
  name: string;
  preview: string;
  status: "converting" | "uploading" | "error";
  progress: number;
  error?: string;
  file?: File;
};

export type UploadFolder = "products" | "categories" | "content" | "brand";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  productId?: number;
  notify?: (message: string, kind?: "ok" | "error") => void;
  /** Storage folder: products (default), categories/collections, content or brand. */
  folder?: UploadFolder;
  /** Maximum number of images kept (default 12). Use 1 for a single replaceable cover. */
  maxFiles?: number;
  /** Human label used in button, dropzone and alt text, e.g. "hero slide". */
  label?: string;
  /** Badge shown on the first image (default "Primary"). */
  primaryLabel?: string;
};

async function convertToWebp(file: File): Promise<{ blob: Blob; name: string }> {
  // createImageBitmap + canvas keeps this off the main thread's decode path and
  // is supported by every current browser. Any failure falls back to the
  // original file when the server accepts its type.
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas unavailable");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob) throw new Error("encoder unavailable");
    const name = file.name.replace(/\.[^.]+$/, "") + ".webp";
    return { blob, name };
  } catch {
    return { blob: file, name: file.name };
  }
}

function uploadFile(
  blob: Blob,
  name: string,
  productId: number | undefined,
  folder: UploadFolder,
  onProgress: (percent: number) => void,
): Promise<{ url: string; path?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/admin/uploads");
    xhr.responseType = "text";
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onerror = () => reject(new Error("Upload failed: the server could not be reached."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    xhr.onload = () => {
      let data: { url?: string; path?: string; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.url) {
        onProgress(100);
        resolve({ url: data.url, path: data.path });
      } else {
        reject(new Error(data.error || `Upload failed (HTTP ${xhr.status}).`));
      }
    };
    const form = new FormData();
    form.append("folder", folder);
    if (productId) form.append("productId", String(productId));
    form.append("file", blob, name);
    xhr.send(form);
  });
}

export default function ImageUploader({
  value,
  onChange,
  productId,
  notify,
  folder = "products",
  maxFiles = 12,
  label = "product photos",
  primaryLabel = "Primary",
}: Props) {
  const single = maxFiles === 1;
  const [pending, setPending] = useState<Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<Pending[]>([]);
  const valueRef = useRef(value);

  pendingRef.current = pending;
  valueRef.current = value;

  useEffect(() => {
    return () => {
      for (const item of pendingRef.current) URL.revokeObjectURL(item.preview);
    };
  }, []);

  function updatePending(id: string, patch: Partial<Pending>) {
    setPending(current => current.map(item => (item.id === id ? { ...item, ...patch } : item)));
  }

  function dropPending(id: string) {
    setPending(current => {
      const target = current.find(item => item.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return current.filter(item => item.id !== id);
    });
  }

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (!files.length) return;
    const accepted: File[] = [];
    for (const file of files) {
      if (!ACCEPT.includes(file.type)) {
        notify?.(`${file.name}: only JPG, PNG or WebP images can be uploaded.`, "error");
        continue;
      }
      if (file.size > MAX_SOURCE_BYTES) {
        notify?.(`${file.name}: larger than 12 MB. Choose a smaller photo.`, "error");
        continue;
      }
      accepted.push(file);
    }
    if (!accepted.length) return;
    const slots = single ? 1 : maxFiles - valueRef.current.length;
    if (slots <= 0) {
      notify?.(`You can keep up to ${maxFiles} images here. Remove one first to add another.`, "error");
      return;
    }
    // Upload a few at a time so several large photos do not saturate a phone connection.
    const queue = accepted.slice(0, slots);
    const workers = Math.min(3, queue.length);
    let cursor = 0;
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (cursor < queue.length) {
          const file = queue[cursor++];
          const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
          const preview = URL.createObjectURL(file);
          setPending(current => [...current, { id, name: file.name, preview, status: "converting", progress: 0, file }]);
          try {
            const { blob, name } = await convertToWebp(file);
            if (blob.size > MAX_UPLOAD_BYTES) throw new Error("Even after compression this photo is larger than 5 MB. Crop or resize it and try again.");
            updatePending(id, { status: "uploading", progress: 0 });
            const result = await uploadFile(blob, name, productId, folder, percent => updatePending(id, { progress: percent }));
            // Append to the latest list (another worker may have finished meanwhile).
            const current = valueRef.current;
            const next = single
              ? [result.url]
              : [...current.filter(url => url !== result.url), result.url].slice(0, maxFiles);
            valueRef.current = next;
            onChange(next);
            dropPending(id);
          } catch (cause) {
            updatePending(id, { status: "error", error: cause instanceof Error ? cause.message : "Upload failed." });
          }
        }
      }),
    );
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= value.length || from === to) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  async function removeAt(index: number) {
    const url = value[index];
    if (!url) return;
    const next = value.filter((_, i) => i !== index);
    // Update the record first so the UI never shows a deleted photo.
    onChange(next);
    setRemoving(url);
    try {
      const res = await fetch(`/api/admin/uploads?url=${encodeURIComponent(url)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) notify?.("Photo removed and deleted from storage.", "ok");
      else if (res.status === 400) notify?.("Photo removed. External image links are not deleted.", "ok");
      else notify?.(data.error || "Photo removed, but storage cleanup failed.", "error");
    } catch {
      notify?.("Photo removed, but storage cleanup could not be reached.", "error");
    } finally {
      setRemoving(null);
    }
  }

  function onDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files?.length) void handleFiles(event.dataTransfer.files);
  }

  const busy = pending.length > 0;

  return (
    <div className="adm-uploader">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={event => {
          if (event.target.files?.length) void handleFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {value.length > 0 ? (
        <ul className="adm-upload-grid" aria-label={`Uploaded ${label}`}>
          {value.map((url, index) => (
            <li key={`${url}-${index}`} className={`adm-upload-item${index === 0 ? " is-primary" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={index === 0 ? "Cover image" : `${label} ${index + 1}`} loading="lazy" />
              {index === 0 ? <span className="adm-upload-primary">{primaryLabel}</span> : null}
              <div className="adm-upload-tools">
                <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label="Move image earlier" title="Move earlier">
                  <Icon name="up" size={12} />
                </button>
                <button type="button" onClick={() => move(index, index + 1)} disabled={index === value.length - 1} aria-label="Move image later" title="Move later">
                  <Icon name="down" size={12} />
                </button>
                {index > 0 ? (
                  <button type="button" onClick={() => move(index, 0)} aria-label="Make this the primary image" title="Make primary">
                    <Icon name="star" size={12} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void removeAt(index)}
                  disabled={removing === url}
                  aria-label="Remove image"
                  title="Remove image"
                  className="is-danger"
                >
                  <Icon name="trash" size={12} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {pending.length > 0 ? (
        <ul className="adm-upload-grid adm-upload-pending" aria-label="Uploads in progress">
          {pending.map(item => (
            <li key={item.id} className="adm-upload-item">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.preview} alt="" />
              {item.status === "error" ? (
                <>
                  <span className="adm-upload-error" title={item.error}>
                    {item.error || "Upload failed"}
                  </span>
                  <div className="adm-upload-tools">
                    <button type="button" onClick={() => item.file && void handleFiles([item.file])} aria-label="Retry upload" title="Retry">
                      <Icon name="refresh" size={12} />
                    </button>
                    <button type="button" onClick={() => dropPending(item.id)} aria-label="Dismiss failed upload" title="Dismiss">
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                </>
              ) : (
                <span className="adm-upload-progress" role="status">
                  <i style={{ width: `${item.status === "converting" ? 8 : item.progress}%` }} />
                  <b>{item.status === "converting" ? "Optimising…" : `${item.progress}%`}</b>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <div
        className={`adm-dropzone${dragging ? " is-dragging" : ""}${busy ? " is-busy" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={`Upload ${label} from this device`}
        aria-busy={busy}
        onClick={() => inputRef.current?.click()}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={event => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={event => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setDragging(false);
        }}
        onDrop={onDrop}
      >
        <Icon name="upload" size={20} />
        <strong>
          {value.length ? (single ? `Replace ${label}` : "Add more photos") : `Upload ${label}`}
        </strong>
        <span>Drag &amp; drop here, or click to browse. JPG, PNG or WebP · up to 12 MB each.</span>
        <small>
          {single
            ? "Compressed to WebP on your device and uploaded straight to Supabase Storage."
            : "Photos are converted to WebP on your device before upload. The first photo is the cover image."}
        </small>
      </div>

      {value.length === 0 && !busy ? (
        <p className="adm-hint" style={{ margin: "8px 0 0" }}>
          No image yet — the storefront falls back to an on-brand default until one is uploaded.
        </p>
      ) : null}
    </div>
  );
}
