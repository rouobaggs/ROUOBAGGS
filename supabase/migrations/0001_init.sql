-- ============================================================================
-- ROUO — Supabase migration 0001
--
-- What is live today: the Next.js app persists its data in JSON files under
-- data/ (catalogue, taxonomy, coupons, orders, users, sessions, messages,
-- search logs, visual index). Supabase is already used for Storage, which is
-- what admin device uploads write to (bucket "rouo-images", folder
-- products/{productId}/... and categories/...).
--
-- What this file does:
--   1. Creates the Storage bucket "rouo-images" and its access policies, so
--      uploads work as soon as SUPABASE_* env vars are set.
--   2. Creates the PostgreSQL schema that mirrors the JSON store for when the
--      app is moved from single-instance JSON files to a shared database
--      (multi-instance hosting / serverless), with Row Level Security.
--
-- Safe to run more than once (idempotent).
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- True when the signed-in user is an unblocked admin. Used by write policies.
-- SECURITY DEFINER so the lookup itself is not subject to profiles RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and coalesce(p.blocked, false) = false
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Storage bucket + policies for admin image uploads
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rouo-images', 'rouo-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may view the public product photos (they are embedded on the store).
drop policy if exists "rouo_images_public_read" on storage.objects;
create policy "rouo_images_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'rouo-images');

-- Only signed-in admins may upload, replace or delete objects.
drop policy if exists "rouo_images_admin_insert" on storage.objects;
create policy "rouo_images_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'rouo-images' and public.is_admin());

drop policy if exists "rouo_images_admin_update" on storage.objects;
create policy "rouo_images_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'rouo-images' and public.is_admin())
  with check (bucket_id = 'rouo-images' and public.is_admin());

drop policy if exists "rouo_images_admin_delete" on storage.objects;
create policy "rouo_images_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'rouo-images' and public.is_admin());

-- Note: the Next.js server uploads with SUPABASE_SERVICE_ROLE_KEY, which
-- bypasses RLS. These policies protect the bucket from direct browser access
-- with the anon key as well.

-- ---------------------------------------------------------------------------
-- 2. Accounts and admin roles (extends Supabase auth.users)
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  admin_role text check (admin_role in ('OWNER', 'MANAGER', 'SUPPORT')),
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

-- New auth users get a customer profile automatically.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. Catalogue
-- ---------------------------------------------------------------------------

create table if not exists public.taxonomy (
  id bigint generated by default as identity primary key,
  kind text not null check (kind in ('category', 'collection')),
  name text not null,
  slug text not null,
  active boolean not null default true,
  image text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, slug)
);

create table if not exists public.products (
  id bigint generated by default as identity primary key,
  slug text not null unique,
  name text not null,
  description text not null default '',
  category text not null default '',
  collection text not null default '',
  collections text[] not null default '{}',
  material text not null default '',
  size text not null default '',
  strap text not null default '',
  mrp integer not null default 0 check (mrp >= 0),
  price integer not null default 0 check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  available boolean not null default true,
  active boolean not null default true,
  new_arrival boolean not null default false,
  bestseller boolean not null default false,
  colors text[] not null default '{}',
  image text not null default '',
  images text[] not null default '{}',
  rating numeric(2, 1),
  rating_count integer not null default 0,
  sales_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_active_idx on public.products (active);
create index if not exists products_category_idx on public.products (category);
create index if not exists products_collection_idx on public.products (collection);
create index if not exists products_colors_gin on public.products using gin (colors);

create table if not exists public.product_variants (
  id bigint generated by default as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  colour text not null,
  sku text not null default '',
  stock integer not null default 0 check (stock >= 0),
  image text not null default '',
  unique (product_id, colour)
);

-- Cached local visual descriptors (colour/shape/structure features computed by
-- lib/embeddings.ts — never Gemini). For large catalogues switch `descriptor`
-- to a pgvector column and an ANN index.
create table if not exists public.visual_index (
  product_id bigint primary key references public.products (id) on delete cascade,
  image_url text not null,
  image_hash text not null,
  model text not null default 'rouo-local-visual-v1',
  dimensions integer not null default 347,
  descriptor jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. Offers
-- ---------------------------------------------------------------------------

create table if not exists public.coupons (
  code text primary key,
  description text not null default '',
  type text not null default 'PERCENT' check (type in ('PERCENT', 'FIXED')),
  value integer not null default 0 check (value >= 0),
  min_subtotal integer not null default 0 check (min_subtotal >= 0),
  max_discount integer,
  usage_limit integer,
  used integer not null default 0 check (used >= 0),
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. Orders (Razorpay) and shipments (Shiprocket)
-- ---------------------------------------------------------------------------

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  gateway_order_id text unique,                -- Razorpay order id
  payment_id text,                             -- Razorpay payment id
  status text not null default 'AWAITING_PAYMENT',
  payment_status text not null default 'PENDING' check (payment_status in ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  coupon_code text references public.coupons (code) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  shipping_address text not null,
  shipping_city text not null,
  shipping_state text not null,
  shipping_pin text not null check (shipping_pin ~ '^[0-9]{6}$'),
  subtotal integer not null check (subtotal >= 0),
  shipping_fee integer not null default 0 check (shipping_fee >= 0),
  discount integer not null default 0 check (discount >= 0),
  total integer not null check (total >= 0),
  failure_reason text,
  -- Shiprocket
  shipment_id text,
  awb text,
  courier text,
  shipment_status text,
  shipment_last_event text,
  shipment_synced_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  failed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists orders_gateway_order_idx on public.orders (gateway_order_id);
create index if not exists orders_customer_email_idx on public.orders (customer_email);
create index if not exists orders_shipment_idx on public.orders (shipment_id);
create index if not exists orders_awb_idx on public.orders (awb);

create table if not exists public.order_items (
  id bigint generated by default as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id bigint references public.products (id) on delete set null,
  name text not null,
  sku text not null default '',
  colour text not null default '',
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price >= 0)
);

create index if not exists order_items_order_idx on public.order_items (order_id);

-- Webhook delivery log for idempotency (Razorpay + Shiprocket).
create table if not exists public.webhook_events (
  id bigint generated by default as identity primary key,
  provider text not null check (provider in ('razorpay', 'shiprocket')),
  event_id text not null,
  event_type text not null default '',
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------------------------------------------------------------------------
-- 6. Support inbox and visual-search logs
-- ---------------------------------------------------------------------------

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text not null default '',
  subject text not null default '',
  message text not null,
  status text not null default 'NEW' check (status in ('NEW', 'READ', 'REPLIED', 'CLOSED')),
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.search_logs (
  id bigint generated by default as identity primary key,
  ok boolean not null,
  matches integer not null default 0,
  top_score numeric(6, 4) not null default 0,
  duration_ms integer not null default 0,
  code text,
  created_at timestamptz not null default now()
);

create index if not exists search_logs_created_idx on public.search_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- 7. updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'taxonomy', 'products', 'coupons', 'orders', 'messages']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Row Level Security
--
-- The Next.js server talks to Postgres with the service_role key (or its own
-- server connection), which bypasses RLS. The policies below define what a
-- browser holding the public anon key is allowed to read or write directly.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.taxonomy enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.visual_index enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.webhook_events enable row level security;
alter table public.messages enable row level security;
alter table public.search_logs enable row level security;

-- Profiles: a signed-in user may read their own row and edit only their name.
-- Column privileges stop a browser from promoting itself to admin.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_name" on public.profiles;
create policy "profiles_update_own_name"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Storefront-readable catalogue: active products, variants of active products,
-- active taxonomy. No anon access to visual descriptors, coupons or orders.
drop policy if exists "products_public_read_active" on public.products;
create policy "products_public_read_active"
  on public.products for select
  to anon, authenticated
  using (active = true or public.is_admin());

drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read"
  on public.product_variants for select
  to anon, authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and p.active = true)
  );

drop policy if exists "taxonomy_public_read_active" on public.taxonomy;
create policy "taxonomy_public_read_active"
  on public.taxonomy for select
  to anon, authenticated
  using (active = true or public.is_admin());

-- Admin writes (only reachable if an admin signs in through Supabase Auth
-- directly; the store's own server uses service_role and bypasses RLS).
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'taxonomy', 'products', 'product_variants', 'visual_index', 'coupons', 'orders', 'order_items', 'webhook_events', 'messages', 'search_logs']
  loop
    execute format('drop policy if exists "admin_full_access" on public.%I', t);
    execute format('create policy "admin_full_access" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end;
$$;

-- Customers may read their own orders by email claim when using Supabase Auth.
drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own"
  on public.orders for select
  to authenticated
  using (lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "order_items_select_own" on public.order_items;
create policy "order_items_select_own"
  on public.order_items for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id
        and lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- Anon gets no table privileges on sensitive tables at all.
revoke all on public.orders, public.order_items, public.messages, public.search_logs,
  public.coupons, public.webhook_events, public.visual_index from anon;
revoke insert, update, delete on public.products, public.product_variants, public.taxonomy from anon;
grant select on public.products, public.product_variants, public.taxonomy to anon, authenticated;
grant select, insert on public.messages to anon, authenticated;   -- contact form
grant all on public.products, public.product_variants, public.taxonomy, public.visual_index,
  public.coupons, public.orders, public.order_items, public.webhook_events, public.search_logs,
  public.messages to service_role;

-- Contact form: visitors may create a message, never read other people's.
drop policy if exists "messages_public_insert" on public.messages;
create policy "messages_public_insert"
  on public.messages for insert
  to anon, authenticated
  with check (status = 'NEW' and reply is null);

-- ============================================================================
-- Done. After moving the runtime to this schema, set DATABASE_URL and replace
-- lib/server-store.ts JSON helpers with SQL queries. Until then the app keeps
-- working on data/*.json and this migration only enables the Storage bucket.
-- ============================================================================
