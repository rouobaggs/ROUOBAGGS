# ROUO storefront

ROUO is a Next.js 16 storefront with a peach visual theme, a replaceable development catalog, catalogue/search pages, cart and wishlist state, an admin catalog editor, and a Razorpay checkout adapter.

## Run locally

```sh
npm install
Copy-Item .env.example .env.local
npm run dev
```

The current sample products in `data/catalog.json` are development examples, not verified ROUO inventory. Replace them with approved products, images, prices and stock before launch. Catalog edits are stored in that JSON file; this is suitable only for a single local instance. The existing Prisma schema is not wired into the runtime yet, so deploy with a database-backed repository before running multiple instances or accepting real orders.

## Accounts and admin access

Authentication is server-side. Passwords are hashed with scrypt (`node:crypto`), sessions are opaque random tokens stored in `data/sessions.json`, and the browser only receives an `httpOnly`, `sameSite=lax` cookie (`rouo_session`). Customer sessions last 30 days; admin sessions last 12 hours. Login is rate limited to 5 attempts per 15 minutes per IP and email.

`/login` offers **Login as Customer** and **Login as Admin**. Customers can sign up or request a password reset; admin accounts cannot be created from the UI. Both portals return the same invalid-credentials message, and credentials for one role are rejected on the other portal.

Create the first administrator from the server shell:

```sh
npm run create-admin -- --email you@rouo.com --name "Your name" --admin-role owner
```

The password is prompted with hidden input (or read from `ROUO_ADMIN_PASSWORD`), must be at least 12 characters, and is stored only as a scrypt hash and salt in `data/users.json`. `/admin` and every admin API check the session role on the server; an anonymous or customer visit is redirected to `/login?portal=admin`. There is no `ADMIN_API_TOKEN` any more. Never commit `.env.local`. Password-reset email delivery needs an email provider that is not configured yet, so reset requests are recorded in the admin inbox and the customer is told a human will follow up.

## Razorpay checkout

Set server-only `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Set `NEXT_PUBLIC_RAZORPAY_KEY_ID` only if needed by a later client-side feature; this checkout obtains its key from the server. Configure a Razorpay webhook to `/api/payment/webhook` for `payment.captured` and `order.paid`. The `/api/payment/order` endpoint recalculates prices, shipping and stock on the server. `/api/payment/verify` checks the checkout signature. No gateway keys are included in the repository, so live checkout stays unavailable until merchant onboarding and credentials are complete.

The published domestic rates checked on 11 December 2026 are 2% plus GST for Razorpay, and 2% plus GST for PayU cards and net banking. PayU UPI pricing varies by business type and transaction volume; Razorpay lists 2% plus GST for UPI (2.15% plus GST for RuPay credit card on UPI). There is no universal lower-cost option from public rates alone. Razorpay is the current adapter because the project already includes its SDK; request both merchant-specific UPI rate cards before choosing on cost.

## AI image search

`/search` uploads a photo to `/api/visual-search`, embeds it with Gemini `gemini-embedding-2` (1536 dimensions; product photos and customer photos share one multimodal vector space) and ranks the catalogue by cosine similarity. Each result shows the product photo, name, price, category, collections, available colours, details and a link to its product page. Below the match threshold the page reports that no close match was found rather than showing a weak result.

The index lives in `data/visual-index.json`, keyed by product id with a SHA-256 hash of the image URL. Unchanged photos are never re-embedded, deleted products are dropped, and a product whose photo changed is re-embedded on its next search — so new products are picked up automatically. The admin dashboard's Products tab also has "Index new photos" and "Rebuild all" controls (`/api/visual-index`, admin only).

Set `GEMINI_API_KEY` in the server environment (from Google AI Studio; never in client code). Without it, `/api/visual-search` returns a clear "not configured" message and the page offers the older on-device colour-histogram preview (`lib/visual-search.ts`), labelled honestly as colour-only.

Embeddings are free on the Gemini free tier, but Google only offers that tier on some projects — a key from a project without it returns `403` "The Gemini API free tier is not available for this project". The app maps that to a plain explanation and stops indexing instead of retrying every photo. In that case either enable billing on the project at aistudio.google.com/billing or use a key from a project that has the free tier.

Paid image embeddings cost about $0.45 per 1M tokens (~258 tokens per image, roughly $0.00012 per image); text is $0.20 per 1M. Indexing a 12-product catalogue costs a fraction of a cent, and even 1,000 customer searches a day would cost a few cents. No extra database, storage or vector service is needed at this catalogue size.

## Catalogue, stock and payments

Storefront pages are server-rendered from `data/catalog.json` and `data/taxonomy.json` on each request, so admin changes appear on the homepage, header, category/collection pages, filters and product pages immediately. Products support multiple images and per-colour variants; checkout and payment order creation enforce the variant's stock, and confirmed payments (verification or webhook) decrement product and variant stock exactly once. Contact submissions and admin message handling use `/api/contact`; customer totals come from real order records via `/api/customers`.

## Admin dashboard

`/admin` (admin session required) is a single client shell that switches twelve modules from the sidebar; the active module is kept in `?m=` so links and the back button work. Modules: Dashboard, Products, Categories, Sellers, Orders, Customers, Homepage & Content, Payments & Finance, Offers & Marketing, Customer Support, AI Image Search, and Settings & Security. A "My account" entry (profile, password, sessions) is available to every role.

Access is role-based. `OWNER` has everything; `MANAGER` has catalogue, orders, customers, content, offers, support and AI search but not finance or settings; `SUPPORT` has orders, customers and support only. Every route calls `requirePermission("<module>")`, so the menu is a convenience and the API is the guard.

Notable behaviour:

- Products support multiple images, colour variants (SKU, stock, per-colour photo), category, collection, MRP, selling price, stock, material, size, strap and description. Edits update counts, category/collection pages, filters, sorting and search immediately.
- Orders carry status, tracking and refunds (request, approve, complete). Completing a refund marks the payment Refunded; money accounting lives in one module so the dashboard and Finance always agree.
- Coupons are validated by the same function that prices the order, and a redemption is counted only when a payment succeeds.
- Settings & Security changes your name and password, signs out other devices, manages admin accounts and roles, blocks accounts, resets passwords, and shows login history plus an activity log. The last active Owner cannot be lost.
- Every admin action writes to `data/activity.json` (last 500 entries) and every sign-in attempt to `data/logins.json` (last 500).

Order tracking at `/tracking` looks up orders by order number via `/api/orders?number=`.

## Contact and customer data

`/contact` posts to `/api/contact` with server-side validation, a honeypot and a per-IP rate limit; submissions are stored in `data/messages.json` and appear in the Customer Support inbox. `/api/customers` aggregates unique customers, order counts and lifetime spend from real order records plus registered customer accounts in `data/users.json` (customers only; admins are excluded). Sample data is for development only.

Orders are recorded in `data/orders.json` for this single-instance development setup. Before production, move catalog, inventory, orders and idempotent payment transitions into PostgreSQL, configure object storage for product images, keep the session/role contract when replacing the JSON user store, and test payment webhooks and stock concurrency in the merchant's Razorpay test account. Founder and sample catalog content still need owner-approved replacements.
