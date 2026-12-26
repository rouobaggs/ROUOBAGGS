# ROUO build status

Last updated: 23 December 2026

## Round 4 - local visual search, device uploads, ROUO Assistant, payments/shipping hardening, compliance, deployment

This round supersedes the Round 2 "Gemini image search" notes and the Remaining blockers section below where they conflict (image search no longer uses Gemini; there is no `owner@rouo.test` account in the repo; `lib/embeddings.ts` was rewritten). See `README.md` for the current, authoritative documentation.

**What was built**

| Area | What changed | Where |
| --- | --- | --- |
| Local visual search (zero AI credits) | YOLO (ONNX, optional) bag crop, then a 347-value local descriptor (HSV histograms, 4×4 colour grid, 16×16 thumbnail, edge structure, aspect ratio) compared with a cached catalogue index. No Gemini or paid vision service is called. Model id `rouo-local-visual-v1` invalidates the old Gemini index automatically. | `lib/embeddings.ts`, `lib/visual-index.ts`, `lib/vision/detect.ts`, `app/api/visual-search/route.ts`, `app/api/visual-index/route.ts`, `app/search/page.tsx` |
| Admin device image upload | Drag-and-drop / browse uploader with WebP conversion in the browser, progress, reorder, primary selector, remove (deletes the stored object), and a URL fallback under "Advanced". Server verifies magic bytes, 5 MB cap, writes to Supabase Storage `products/{productId}/…` (`products/drafts/…` before save). | `components/admin/ImageUploader.tsx`, `lib/storage.ts`, `app/api/admin/uploads/route.ts`, `components/admin/Products.tsx`, `app/api/admin/products/route.ts`, `app/rouo.css` |
| ROUO Assistant | Floating collapsible chat widget (quick prompts, typing indicator, inline product cards with Add to Cart, outfit photo attach) and `POST /api/chat` grounded on the live catalogue with strict guardrails. Without `GEMINI_API_KEY` it answers offline from the catalogue and says so. | `components/StorefrontChat.tsx`, `app/api/chat/route.ts`, `lib/chat.ts`, `lib/gemini.ts`, `app/layout.tsx` |
| UI polish | Toasts on add-to-cart / wishlist, neutral ROUO placeholder when a product has no photo, hover/focus micro-interactions, skeletons, reduced-motion support, footer policy links. | `lib/shop-store.tsx`, `components/Storefront.tsx`, `app/rouo.css` |
| Razorpay hardening | Shared locked order store (`data/orders.json`), server-side totals/coupon re-check, HMAC verify, idempotent `markOrderPaid` (stock + coupon counted once across verify and webhook), webhook `payment.captured` / `order.paid` / `payment.failed` with amount-mismatch guard; a paid order is never downgraded. | `lib/orders.ts`, `app/api/payment/order|verify|webhook/route.ts`, `app/api/orders/route.ts` |
| Shiprocket | Token cache (24 h, refresh on 401), check-pincode (flagged demo estimate when unconfigured), create-order (admin, PAID orders only, idempotent, stored as PENDING/MOCK without credentials), track, webhook (HMAC or body token). Rewritten tracking page. | `lib/shiprocket.ts`, `app/api/shipping/**`, `app/tracking/page.tsx` |
| Compliance pages | `/privacy-policy`, `/terms-and-conditions`, `/refund-policy`, `/shipping-policy`, `/contact` (shared server-rendered layout reading contact details from settings); `/privacy`, `/terms`, `/shipping` redirect to the new URLs. Copy dated 23 December 2026 — needs legal review. | `components/PolicyPage.tsx`, `app/*-policy/page.tsx`, `app/privacy|terms|shipping/page.tsx` |
| Deployment | `output: "standalone"`, `serverExternalPackages`, `outputFileTracingIncludes`; CORS via Next 16 `proxy.ts`; `/health`; `vercel.json`, `render.yaml`, `Dockerfile`, `.dockerignore`, `Procfile`; `.env.example` rewritten; SQL migration with Storage bucket/policies and target PostgreSQL schema + RLS; optional YOLO fetch script. | `next.config.ts`, `proxy.ts`, `app/health/route.ts`, `vercel.json`, `render.yaml`, `Dockerfile`, `.dockerignore`, `Procfile`, `.env.example`, `supabase/migrations/0001_init.sql`, `scripts/fetch-yolo-model.mjs` |

**Verification (23 December 2026, production build on Node 26.3.0)**

- `npx tsc --noEmit` → exit 0. `npm run build` → exit 0, all routes listed, standalone server emitted.
- HTTP smoke tests (unconfigured services): 19/19 passed — `/health`, `/`, `/shop`, `/search`, `/tracking`, policy pages and legacy redirects, footer links, `/admin` → `/login?portal=admin`, `/api/chat` offline answer + 400 validation, admin uploads 401 without session, shipping create-order 401 without session, check-pincode demo estimate + 400, tracking 404, orders lookup 404/list 401, payment routes 503 without keys, webhook 503, CORS preflight, visual-search 400 on missing file.
- Visual search live tests: 6/6 passed — a catalogue photo returns itself as the top match with score 1.0 (12 products indexed); a blank synthetic image returns 0 matches; a text file is rejected 415; CORS allows `https://rouo.vercel.app` and `https://*.vercel.app`, refuses `https://evil.example`. A bug was found and fixed here: the descriptor was 348 numbers while `EMBEDDING_DIMENSIONS` said 346 (and the aspect-ratio index was off by one), so every cached vector was treated as stale and no matches were returned. Constants are now derived from block sizes (347 values).
- Payment/webhook/admin/shipping integration tests with temporary dummy Razorpay keys, a temporary test admin and three seeded orders: 18/18 passed — bad verify signature 400; valid HMAC marks PAID, stock 18→17, coupon `used` 0→1; verify replay `alreadyPaid` with no double effects; webhook bad/missing signature 401; `payment.captured` replay is a no-op; amount mismatch does not mark paid; `payment.failed` marks FAILED once and never downgrades a PAID order; unknown order verify 404; admin login; uploads 503 `storage_not_configured` when Supabase env is absent; admin search status 200; create-order for a PAID order stored as `MOCK`/pending, 409 for a failed order, 404 for unknown; public tracking returns shipment + pending tracking without customer fields; order lookup includes shipment; Shiprocket webhook 503 without token; logout invalidates the session. The `data/` directory was backed up before and restored byte-for-byte afterwards; the test admin, orders and env values are not in the repo.

**Not verified here (needs credentials or a browser)**

- No real Supabase, Gemini, Razorpay or Shiprocket credentials exist in this workspace, so no live calls to those services were made. All unconfigured paths were verified to degrade clearly.
- `onnxruntime-node` and `models/yolov8n.onnx` are not installed; the detector reports `none (full-photo fallback)`.
- No browser was attached: UI (chat widget, uploader, search page, policy layouts) was verified by build + HTTP/HTML/CSS checks only, not visually. Mobile and desktop appearance still need a visual pass.
- Docker image was not built in this environment.

**Gaps carried forward**

- Persistence is still JSON files in `data/` (single instance). Vercel's filesystem is ephemeral, so run the API on Render with a persistent disk or move to PostgreSQL using the migration before taking live orders there.
- No admin button yet for "Create Shiprocket shipment" (route exists; call it from an admin session).
- No email provider (password reset and order confirmation emails).
- Optional YOLO model weights are fetched with `npm run vision:model`; verify the licence of whichever ONNX export you use.
- Policy text is a solid starting point but must be reviewed by a lawyer; add registered business name, address and grievance officer.
- `next start` prints a warning when `output: "standalone"` is set but serves the app and static assets correctly (checked: all `/_next/static` assets 200, CSS contains the new classes). The standalone server and Docker image use `node server.js`.

## Round 3 - full admin panel, 12 modules (77/77 live checks)

Every module in the requested list is built, connected to the real backend and exercised against a running dev server. Writes in the audit created real records, verified them, then removed them.

| # | Module | What it does | Route |
|---|---|---|---|
| 1 | Dashboard | Revenue, orders, customers, low stock, best sellers, 14-day chart, category donut, recent activity | `/api/admin/overview` |
| 2 | Products | Create/edit/delete, images, colour variants with per-variant stock, publish/hide, approval state | `/api/admin/products` |
| 3 | Categories | Categories and subcategories, images, order, rename cascade, guarded delete | `/api/taxonomy` |
| 4 | Orders | Status flow, tracking, refund request/approve/complete, printable invoice | `/api/admin/orders` |
| 5 | Customers | Profiles from accounts + orders, lifetime spend, block/unblock, history drawer | `/api/customers` |
| 6 | Sellers | Applications, approve/reject/suspend, per-product approval, real performance | `/api/admin/sellers` |
| 7 | Homepage & Content | Announcement, banners, featured products, collections, about, contact, footer, founder | `/api/admin/content`, `/api/founder` |
| 8 | AI Image Search | Index health, rebuild, 14-day search chart, failure breakdown by code, threshold/limit config | `/api/admin/search` |
| 9 | Payments & Finance | Transactions, refund queue, gateway status, commission and refund window, CSV export | `/api/admin/finance` |
| 10 | Offers & Marketing | Coupon CRUD, expiry, caps, pause, redemption stats from real orders, checkout integration | `/api/admin/coupons`, `/api/coupons/validate` |
| 11 | Customer Support | Inbox, read/reply/close/reopen, replies stored on the message | `/api/admin/support` |
| 12 | Settings & Security | Profile, password change, sign out other devices, admin team, roles, block, password reset, login history, activity log | `/api/admin/settings` |

### Roles

`OWNER`, `MANAGER` and `SUPPORT` map to explicit permission lists in `lib/admin/types.ts`. Every admin route calls `requirePermission("<module>")`, so a hidden menu item is not the protection. The audit proved: a Manager is refused finance (401) and cannot manage the team (403); Support is refused products (401) but can read orders (200); demoting a Manager removes product access on the very next request.

Guard rails: the last active Owner cannot be demoted or blocked, you cannot change your own role or block yourself, and blocking an admin revokes all of their sessions immediately.

### Round 3 audit

- **77/77 live checks passed** on `localhost:3000`: anonymous guards, all 12 module endpoints, product/category/coupon create-update-delete cycles, coupon validation at checkout, content/finance/search settings round-trips (restored after), profile save, role and blocking flows, password change with old/new login, and storefront pages (home, shop, search, product, cart, checkout, about, contact).
- **`npx tsc --noEmit` clean**, **`npm run build` succeeds**, **`npm run lint` has 0 errors** (37 pre-existing warnings remain, mostly in storefront files written earlier).
- **Leak scan:** no response and no source file contains the Gemini key, `passwordHash`/`salt`, or Razorpay secrets. `/api/admin/finance` reports only `configured` plus `live|test|none`.
- **Bugs found and fixed in this round:** the dashboard double-counted refunds (now one shared `lib/admin/finance.ts` used by both Finance and the dashboard); the Owner guard wrongly blocked demoting a Manager; `useApi` caused cascading renders; the Content form copied server data in an effect (split into loader + editor); the Settings profile save read an empty edit buffer.
- Test admin, audit accounts, sessions and test-generated log entries were removed after the run. One local development admin remains so the panel can be opened immediately: **`owner@rouo.test` / `RouoCheckPass123!`** (OWNER). Delete it or change its password before any public deployment, and create the real account with `npm run create-admin -- --email you@rouo.com --name "Your name" --admin-role owner`.

## Round 2 - catalogue, auth and Gemini image search (33/33 endpoint checks)

The seven requested fixes were implemented on the existing architecture, then audited against a live dev server with real HTTP requests, rendered-HTML assertions and data-file inspection. A production build also passes.

| # | Requested fix | Result | Evidence |
|---|---|---|---|
| 1 | Category counts equal the products they open | Pass | One shared module (`lib/filter-products.ts`) drives storefront, badges, `/api/catalog` and `/api/taxonomy`. Every category and collection badge matched its filtered total |
| 2 | Colour filter is single-select | Pass | `/shop?colour=Blush` renders one product and one `aria-pressed="true"` chip; Black does not leak Blush-only products; Clear All resets the colour with the other filters |
| 3 | Founder reads "Eliza, Founder" | Pass | Server-rendered homepage contains `Eliza, Founder`; old local placeholder value purged; copy stored in `data/founder.json` |
| 4 | Wallets uses a real wallet photo | Pass | Two real wallet products (ids 11, 12) added with wallet photography; the unrelated fallback image mapping is removed |
| 5 | Three collections in one row | Pass | Homepage renders exactly 3 `collection-card` items in a `1.12fr 1fr 1.12fr` grid that collapses to one column at 900px |
| 6 | Gemini image search | Blocked on Gemini billing | Upload, embedding, cache, index, ranking and no-results paths are built. A real key from the owner authenticates, but Google returns `403 The Gemini API free tier is not available for this project`, so no embedding can be produced until billing is enabled on that project or a free-tier project is used |
| 7 | Customer and admin login | Pass | Signup, login, logout, role protection, portal separation, invalid-credential copy, redirects and session persistence across restart all exercised |

### Round 2 audit details

- 33/33 endpoint checks passed: counts, colour filtering, founder copy, wallet photo, one-row collections, signup/session cookie, customer/admin portal separation, `/admin` protection, admin API protection, logout, volume writes, and visual-search fail-closed behaviour.
- Without `GEMINI_API_KEY`, `/api/visual-search` returns 503 with a message naming the missing variable instead of pretending to search.
- With a deliberately invalid key, the server reached `generativelanguage.googleapis.com`, received the key rejection, skipped index building and returned a specific error listing the first failed product. Vectors were not written.
- Session persistence across a server restart was confirmed with the pre-restart cookie.
- Test accounts and sessions created by the audit were deleted afterwards; `data/users.json` and `data/sessions.json` are absent until the owner creates an admin.
- No desktop browser was attached, so colour-chip clicks, login form submissions and mobile appearance were verified through the same endpoints and server-rendered markup the UI uses, not by clicking.

## Task 1 functional audit - 72/72 automated checks passed

The audit ran against a production build on a local server with real HTTP requests, rendered HTML assertions and data-file inspection. It did not use a browser because no desktop browser was attached to the session; UI interactions were verified through the same endpoints and server-rendered markup the UI uses.

| # | Requested test | Result | Evidence |
|---|---|---|---|
| 1 | Add, edit, delete categories | Pass | Add/rename/rename-collision/deactivate/delete; in-use delete returns 409; duplicate returns 409 |
| 2 | Changes reflect on homepage, header, catalogue | Pass | Homepage card count 6→7, header panel link present, catalogue filter present; rename and delete reflected; deactivate hides from all three |
| 3 | Products with multiple images and variants | Pass | 2 images + 2 colour variants saved; gallery, both SKUs and variant stock render |
| 4 | Product edits persist after refresh and restart | Pass | Second request and full server restart both show edited name, price, images and variant |
| 5 | Contact form and customer messages | Pass | Invalid input 400 with field errors; valid input 201 with MSG- reference; admin list, read status, admin-only guard |
| 6 | Total Customers uses actual records | Pass | 3 unique order customers, 1 repeat, lifetime spend from paid orders only, unpaid counted but not billed |
| 7 | All admin tabs | Pass (markup + endpoints) | Six tabs render; orders, messages, customers, taxonomy and catalog endpoints all exercised. Tabs were not click-tested in a browser |
| 8 | Mobile responsiveness | Partial | All layouts have 1100/900/600px breakpoints and fixed-width overflow was corrected for admin rows, nav and forms. Not visually verified without a browser |
| 9 | Production build | Pass | `next build` completes with no TypeScript or lint errors; all 25 routes generated |

### Bugs found and fixed during the audit

- Checkout and payment order creation ignored per-colour variant stock. Both now enforce the variant's stock and use the variant SKU on the order line.
- Paid orders did not reduce inventory. Verification and webhook now decrement product and variant stock exactly once; replays are guarded.
- Homepage only showed the first five categories, so a new sixth/seventh category never appeared. Now all active categories render.
- Deactivated categories still appeared on the homepage and filters when products used them. Active-only filtering now applies consistently.
- The header had no category entry point. A server-rendered Categories panel was added with live counts.
- Direct visits to newly added products showed a false "not found" before the client fetch. Storefront pages now receive live catalogue data from the server layout, and a loading state covers the gap.
- Admin used to show empty orders/messages when its credential was wrong; it now reports an expired session and asks the admin to sign in again.
- Admin rows and the navigation could overflow at narrow widths; mobile rules were added.

## Data files (single-instance development)

- `data/catalog.json` — products (images, variants, prices, stock).
- `data/taxonomy.json` — categories and collections with active flags.
- `data/messages.json` — contact submissions (created on first message).
- `data/orders.json` — order records (created at first checkout).
- `data/users.json` — customer and admin accounts; scrypt salt + hash only (created by signup or `scripts/create-admin.mjs`).
- `data/sessions.json` — active session tokens with role and expiry (created at first login).
- `data/founder.json` — owner-editable founder section (created when first saved).
- `data/visual-index.json` — Gemini image embeddings keyed by product id (created when the index is built).
- `data/customers.json` — legacy file, no longer read; customers come from `users.json` plus orders.

All sample products are development placeholders, not real inventory. Test products, orders, messages and audit accounts were removed after the audits.

## Remaining blockers

### Database

- Needs a database choice and `DATABASE_URL` (PostgreSQL/Supabase, or SQLite locally).
- Runtime persistence is JSON. Prisma schema exists but is not wired.
- Authentication is server-side but JSON-backed; move `users.json`/`sessions.json` into the database before multiple instances.

### AI image search

- The owner's key is installed in `.env.local` (git-ignored, server-side only). Google accepts the key but the project has no Gemini free tier: every embedding returns `403 The Gemini API free tier is not available for this project`. Nothing can be indexed or matched until either (a) billing is enabled on that project at aistudio.google.com/billing, or (b) a key from a project with the free tier is used.
- The failure is handled: the index stops after the first refused photo instead of retrying all of them, and both `/search` and the admin index control show the billing explanation (HTTP 402 `code: "billing"`) instead of "check your API key".
- Real-upload matching, the 0.5 cosine threshold and the duplicate-photo tie between products 3/8 and 4/10 (they share image URLs) still need testing and tuning once embeddings work.
- Password-reset email needs an email provider; reset requests currently reach the admin inbox only.

### Task 4 — payments

- Razorpay verification and webhook logic were tested with locally generated HMAC signatures (order confirmed, replay guarded, inventory decremented, bad signatures rejected).
- Live payment still requires merchant keys, a public webhook endpoint and merchant verification. No real payment was attempted.

### Other

- Figma could not be opened in this environment; design fidelity is unverified.
- Founder and product content are placeholders awaiting owner approval.
- Mobile appearance needs a visual pass on a device or connected browser.
