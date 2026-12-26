# ROUO storefront, admin and API

ROUO is a single Next.js 16 (App Router) application that contains the customer storefront, the role-based admin panel at `/admin`, and every API route. It uses a peach visual theme, a catalogue stored in `data/catalog.json`, cart/wishlist state, Razorpay prepaid checkout, Shiprocket shipping hooks, a catalogue-grounded shopping assistant, and a local (zero-AI-credit) visual search.

## Run locally

```sh
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000. The app starts without any credentials and degrades gracefully: visual search works immediately, the assistant answers from the catalogue, uploads report that storage is not configured, and checkout asks for Razorpay keys. `GET /health` shows which services are configured.

Create the first administrator from the server shell:

```sh
npm run create-admin -- --email you@rouo.com --name "Your name" --admin-role owner
```

The password is prompted with hidden input (or read from `ROUO_ADMIN_PASSWORD`), must be at least 12 characters, and is stored only as a scrypt hash and salt in `data/users.json`. Customer sign-up can never create an admin. Older development notes in `docs/STATUS.md` mention a `owner@rouo.test` test account — that file is not in the repository and must never exist in a public deployment.

## Environment variables

All variables are documented in [`.env.example`](.env.example). Summary:

| Group | Variables | Needed for |
| --- | --- | --- |
| Storage | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | Admin device uploads (`/api/admin/uploads`) |
| Staff portal | `ADMIN_ACCESS_CODE` | Third sign-in factor for `/login?portal=admin` (empty = staff sign-in locked) |
| Assistant | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL` | AI replies in the ROUO Assistant (`/api/chat`) and the admin sale-banner copywriter (`/api/admin/sale-banner`) |
| Payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Prepaid checkout |
| Shipping | `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_DEFAULT_WEIGHT_KG` | Pincode estimates, shipments, tracking, webhook |
| URLs / CORS | `FRONTEND_URL`, `BACKEND_URL`, `ALLOWED_ORIGINS` | Split deployment (Vercel storefront + Render API) |
| Local vision | `YOLO_MODEL_PATH`, `VISUAL_DETECTOR`, `YOLO_CONFIDENCE`, `VISUAL_MATCH_THRESHOLD` | Optional YOLO crop step in visual search |
| Reserved | `DATABASE_URL` | Future PostgreSQL migration (not wired) |

Never put secrets in `NEXT_PUBLIC_*` variables. Only the server reads them.

## Accounts and admin access

Authentication is server-side. Passwords are hashed with scrypt (`node:crypto`), sessions are opaque random tokens stored in `data/sessions.json`, and the browser only receives an `httpOnly`, `sameSite=lax` cookie (`rouo_session`). Customer sessions last 30 days; admin sessions last 12 hours. Login is rate limited to 5 attempts per 15 minutes per IP and email.

`/login` is the customer sign-in page: email and password only, with no visible staff switch. The staff portal has its own address, `/login?portal=admin` (linked discreetly as "Staff" in the footer bottom bar), and asks for three things: work email, password and the **staff access code** from `ADMIN_ACCESS_CODE`. The code is compared (timing-safe) before any user lookup; a wrong code gets the same generic error as a wrong password, and if `ADMIN_ACCESS_CODE` is empty staff sign-in fails closed with `503`. Admin accounts cannot be created from the UI. `/admin` and every admin API check the session role on the server; an anonymous or customer visit is redirected to `/login?portal=admin`. There is no `ADMIN_API_TOKEN`.

## Homepage sale banner

`Settings → Site content → Sale banner` in the admin panel controls a full-width strip that renders directly below the hero on the homepage and only while its toggle is ON (with no active banner the slot renders nothing).

- Fields: eyebrow, title, discount text, description, coupon code, CTA label, CTA link, palette theme (`Espresso & Cream`, `Blush & Rose`, `Rose Clay`, `Ivory & Peach` — all ROUO palette values) and layout (`Editorial`, `Split`, `Ticker`).
- **Generate Banner with Gemini** (`POST /api/admin/sale-banner`) sends the admin's brief, the palette and the live coupon codes to Gemini and returns a draft for preview; nothing is saved until the admin presses **Save & publish**. Without `GEMINI_API_KEY` (or if Gemini fails) the same button uses the deterministic ROUO-palette template generator and says so.
- Publishing goes through `PATCH /api/admin/content` with `{ saleBanner: { ...draft, active: true } }`; the storefront reads it from the root layout, so the change is live on the next page load.

Access is role-based. `OWNER` has everything; `MANAGER` has catalogue, orders, customers, content, offers, support and the image-search module but not finance or settings; `SUPPORT` has orders, customers and support only. Every route calls `requirePermission("<module>")`, so the menu is a convenience and the API is the guard.

## Admin: uploading product photos from your device

The product editor uses a drag-and-drop / click-to-browse uploader (`components/admin/ImageUploader.tsx`):

- Accepts `image/jpeg`, `image/png`, `image/webp`; up to 12 MB per source file, up to 12 files per batch.
- Converts and compresses each photo to WebP in the browser (longest edge 1600 px, quality 0.85), then uploads with live progress (up to 3 at a time) to `/api/admin/uploads`.
- Shows ordered thumbnails with move earlier / move later, "make primary" (the first photo is the cover) and remove. Removing a stored photo also deletes it from Supabase Storage after the product record is updated.
- A product without a photo shows a neutral ROUO placeholder on the storefront — never a random stock image. Product photos are displayed with `object-fit: cover` only; they are never regenerated or filtered.
- A collapsed "Advanced: add a photo by URL instead" section keeps the old URL inputs for externally hosted images.

Server side (`app/api/admin/uploads/route.ts`) checks the admin session and `products` permission, verifies the file's magic bytes (not just the MIME type), caps uploads at 5 MB, and writes to the Supabase Storage bucket (`SUPABASE_BUCKET`, default `rouo-images`) at `products/{productId}/...` or `products/drafts/...` (before the product is saved). Deleting a product (`DELETE /api/admin/products`) removes its stored photos too. Without Supabase env vars the route answers `503 { code: "storage_not_configured" }` and the uploader shows that message.

Apply `supabase/migrations/0001_init.sql` to create the bucket and its policies (public read, admin-only writes).

## ROUO Assistant (catalogue-grounded chat)

A floating, collapsible chat widget (`components/StorefrontChat.tsx`) appears on storefront pages (hidden on `/admin` and `/login`). It offers quick prompts, a typing indicator, image upload for outfit matching, and inline product cards with photo, name, price, link and **Add to Cart**.

`POST /api/chat` accepts `{ message?, image?, history? }`:

1. Validates the body with zod (message ≤ 1200 chars; optional JPG/PNG/WebP data URL ≤ 5 MB) and rate limits per IP (20 requests/minute).
2. Loads the live, visible catalogue and builds a numbered product list. The model receives that list as its only source of truth and is instructed to return JSON `{ "reply": "...", "productIds": [...] }` with 0–4 ids of in-stock products only. Returned ids are mapped back to real catalogue products on the server, so a card can never be invented.
3. Guardrails in `lib/chat.ts` cover: no invented products, prices, discounts, URLs or coupons; only the published shipping (free ≥ ₹2,500, else ₹99) and 7-day return policy; outfit photos get 2–4 matched bags with colour/silhouette reasoning; off-topic requests are declined; replies stay concise and in the customer's language.
4. **No `GEMINI_API_KEY`?** The route still answers `200` with `mode: "offline"` from a local rule-based catalogue matcher (budget, category, colour, occasion) and the widget says the AI stylist is not connected. If Gemini errors (rate limit, billing, timeout) the same fallback is returned with a short notice, so the widget never dead-ends.

`lib/gemini.ts` is the only module that talks to Google (`gemini-2.5-flash` by default, override with `GEMINI_CHAT_MODEL`). It is server-only.

## Local visual search — no Gemini, no paid AI

`/search` accepts a text query or a photo (camera button in the search bar, drag-and-drop, or "Choose a photo"). The pipeline in `app/api/visual-search/route.ts` is entirely local:

1. **Detect (optional):** if `onnxruntime-node` is installed and a YOLOv8n ONNX model is present (`models/yolov8n.onnx`, fetched with `npm run vision:model`), `lib/vision/detect.ts` runs inference, keeps the most confident COCO class among backpack (24), handbag (26) and suitcase (28), and crops to it. Without the runtime or model, or when no bag is found, the full photo is used and the response says `detection.detector: "none"`.
2. **Describe (local):** `lib/embeddings.ts` uses `sharp` to build a 347-number descriptor from the photo: HSV colour histogram, a 4×4 RGB spatial grid, a 16×16 greyscale thumbnail, edge energy/coverage/orientation, and aspect ratio. No network call, no paid service.
3. **Compare:** the product catalogue's descriptors are cached in `data/visual-index.json` (`lib/visual-index.ts`). New or changed product photos are indexed lazily (max 12 per search, concurrency 2); unchanged photos are not re-downloaded. Scores are combined into a bounded 0–1 similarity; matches above the admin threshold (`Settings → AI Image Search`, default 0.5) are returned, top 8, with photos, names, prices, colours and links.

The old Gemini index is ignored automatically because the model id changed to `rouo-local-visual-v1`. The storefront shows a scan animation while waiting, a detection box over the uploaded photo when a bag was cropped, skeleton cards while loading, and clear empty/error states. Uploads are used for the search only and are not saved. The admin "AI Image Search" module now reads "Local engine · zero AI credits" and logs every attempt (including rejected uploads) in `data/search-logs.json`.

To enable the optional YOLO layer:

```sh
npm install onnxruntime-node
npm run vision:model
```

`/health` then reports `visualSearch.detector: "yolo"`. The default model URL is a public Hugging Face YOLOv8n ONNX export; pass `--url <direct .onnx link>` if you prefer another YOLOv8 detection export. Verify its licence before production use.

## Payments (Razorpay)

- `POST /api/payment/order` ignores browser prices: it re-reads `data/catalog.json`, checks availability and per-colour stock, applies the shipping rule (free ≥ ₹2,500, else ₹99), re-validates the coupon against the server subtotal, creates the Razorpay order in paise, and records the order (via `lib/orders.ts`, under a file lock) with status `AWAITING_PAYMENT`.
- `POST /api/payment/verify` checks the HMAC-SHA256 signature of `razorpay_order_id|razorpay_payment_id` and marks the order paid through `markOrderPaid`.
- `POST /api/payment/webhook` verifies `x-razorpay-signature` against the raw body with `RAZORPAY_WEBHOOK_SECRET` and handles `payment.captured`, `order.paid` (also checks the captured amount matches the order total) and `payment.failed`. A paid order is never downgraded by a late failure event.
- `markOrderPaid` is idempotent and runs under `withLock("orders.json")`: stock (product + colour variant) is decremented and the coupon's `used` counter is incremented exactly once, whether the verify call or the webhook arrives first.

## Shipping (Shiprocket)

`lib/shiprocket.ts` holds a cached bearer token (in-memory on `globalThis`, refreshed daily or on 401) and the API calls. Routes:

| Route | Access | Purpose |
| --- | --- | --- |
| `POST/GET /api/shipping/check-pincode` | public, rate limited | Delivery estimate for a 6-digit pincode; live courier list when configured, otherwise a clearly flagged `mock: true` demo estimate |
| `POST /api/shipping/create-order` | admin | Creates a Shiprocket shipment for a **paid** order, stores shipment id / AWB / courier on the order. Idempotent for orders that already have a shipment. Without credentials the order is marked `PENDING`/`MOCK` and nothing fails |
| `GET /api/shipping/track/[orderId]` | public | Tracking events for an order number, or a safe `pending` state; never returns customer details |
| `POST /api/shipping/webhook` | Shiprocket | Requires `SHIPROCKET_WEBHOOK_TOKEN` (HMAC-SHA256 in `x-shiprocket-signature`, or a matching `token` field). Records the latest status on the matching order; idempotent |

`/tracking` shows order status, shipment details and a pincode estimate form.

## Compliance pages

Footer links point to `/privacy-policy`, `/terms-and-conditions`, `/refund-policy`, `/shipping-policy` and `/contact` (all server-rendered from `components/PolicyPage.tsx`; contact details come from `data/settings.json`). Old short URLs `/privacy`, `/terms` and `/shipping` redirect to the new pages. Have a lawyer review the policy text and add your registered business name, address and grievance officer details before going live.

## Deployment

The app is one Next.js server (`next start`) plus static assets, so it can run on Vercel, on Render, or as a Docker container.

### Vercel

- Import the repository; `vercel.json` sets the framework, build command and long durations for `/api/chat`, `/api/visual-search` and `/api/visual-index` (60 s). The rewrites list keeps both the storefront routes and `/admin` served by the Next app (no SPA catch-all that would shadow real pages).
- Add the environment variables from `.env.example` in Project → Settings → Environment Variables (`SUPABASE_*`, `GEMINI_*`, `RAZORPAY_*`, `SHIPROCKET_*`, `ALLOWED_ORIGINS`, optional `YOLO_*`).
- Set the Razorpay webhook to `https://<domain>/api/payment/webhook`.
- Note: Vercel's filesystem is ephemeral and read-only outside `/tmp`, so `data/*.json` writes (orders, users, sessions) do not persist across deployments/functions there. Use Vercel for the storefront/UI and host the API on Render, or move persistence to PostgreSQL (`supabase/migrations/0001_init.sql`) before taking live orders on Vercel.

### Render

- `render.yaml` is a Blueprint for a Node web service: `npm ci && npm run build`, start `npx next start -H 0.0.0.0 -p $PORT`, health check `/health`, region Singapore. Set the `sync: false` variables in the dashboard.
- `data/*.json` lives on the instance disk. It survives restarts but not redeploys/recreates unless you attach the persistent disk shown (commented) in `render.yaml`.

### Docker / any VPS

```sh
docker build -t rouo .
docker run -p 3000:3000 --env-file .env.production -v rouo-data:/app/data rouo
```

The image uses Next's standalone output, listens on `0.0.0.0:$PORT`, exposes `/health`, and keeps runtime data in the `/app/data` volume. A `Procfile` (`web: npx next start -H 0.0.0.0 -p ${PORT:-3000}`) is included for PaaS platforms that use one.

### Split deployment and CORS

When the storefront is on Vercel and the API server on Render, set `FRONTEND_URL` / `ALLOWED_ORIGINS` on the API (for example `https://rouo.vercel.app,https://*.vercel.app`). `proxy.ts` (Next 16's replacement for `middleware.ts`) adds CORS headers for `/api/*` only to those origins plus localhost in development, and answers preflight `OPTIONS` requests. Webhooks from Razorpay/Shiprocket are server-to-server and need no CORS.

### Health check

`GET /health` returns `{ status: "ok", uptimeSeconds, services: { store, storage, chat, visualSearch, razorpay, shiprocket } }` with only booleans — never secrets. Use it as the Render health check path or a container/uptime probe.

## Razorpay and Shiprocket: test → live checklist

**Razorpay**

1. In Razorpay Dashboard → Account & Settings → API Keys, generate **test** keys and set `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (`rzp_test_…`). `GET /health` should show `razorpay.configured: true`.
2. Add a webhook for `https://<staging-domain>/api/payment/webhook` with events `payment.captured`, `order.paid`, `payment.failed`; put its signing secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Run test payments by UPI, card, netbanking and wallet. Confirm: order shows `CONFIRMED`/`PAID`; stock drops exactly once even if the browser callback and the webhook both fire; coupon `used` increments once; a failed payment shows `PAYMENT_FAILED` and can be retried with a new order; the webhook dashboard shows `200` responses.
4. Refund a test payment from Razorpay and confirm the order status you expect in admin (refund handling is manual today; no automatic `refund.*` webhook is processed).
5. Complete KYC/bank verification, switch to **live** keys (`rzp_live_…`), create the live webhook with the same events, and repeat one small live order + refund before announcing launch.

**Shiprocket**

1. Create a Shiprocket API user (Settings → API → Configure) and set `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`; set pickup location name and pincode (`SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`). `GET /health` should show `shiprocket.configured: true`.
2. Check `POST /api/shipping/check-pincode` with a serviceable and a non-serviceable pincode; compare with the Shiprocket dashboard.
3. Pay a test order, sign in to `/admin`, and call `POST /api/shipping/create-order` with `{ "orderNumber": "RO-…" }` (admin session cookie required). Confirm the shipment and AWB appear in Shiprocket and on `/tracking`.
4. Put a shared secret in `SHIPROCKET_WEBHOOK_TOKEN` and add the webhook URL `https://<domain>/api/shipping/webhook` in Shiprocket (or relay it through your own endpoint that signs the raw body with HMAC-SHA256 in `x-shiprocket-signature`). Confirm status updates show on `/tracking`.
5. Rehearse one return/RTO flow, then enable the live courier settings. Shipment creation is currently triggered by an authenticated admin API call; there is no admin button yet (see "Known gaps").

## Data and known gaps

- **Persistence is JSON files in `data/`** (catalogue, taxonomy, coupons, settings, founder, users, sessions, orders, messages, activity, logins, search logs, visual index). This is single-instance only: two instances (or serverless functions) do not share state. `lib/orders.ts` serialises order writes with an in-process lock, which protects one Node process. `supabase/migrations/0001_init.sql` provides the PostgreSQL schema, RLS and the Storage bucket for the next step; the Prisma schema in `prisma/` remains unwired.
- **No production credentials are included.** Without Supabase keys, device uploads return a clear `storage_not_configured` message. Without Razorpay keys, checkout says online payment is not configured. Without Shiprocket credentials, pincode estimates are flagged demo values and shipment creation stays pending. Without `GEMINI_API_KEY`, the assistant answers offline from the catalogue.
- **YOLO is optional and not installed by default.** Run `npm install onnxruntime-node` and `npm run vision:model` to enable it; otherwise visual search matches on the full photo.
- **Admin shipment button:** shipment creation and tracking exist as API routes and public tracking; there is no button in the admin Orders module yet.
- **Email:** password-reset and order-confirmation emails still need an email provider.
- **Content:** the sample products in `data/catalog.json` are development examples. Replace them with approved products, photos, prices, stock and legal details before launch.
- **Sample-data note:** `docs/STATUS.md` describes earlier audit rounds; where it mentions Gemini image search or an `owner@rouo.test` account, treat this README as current.
