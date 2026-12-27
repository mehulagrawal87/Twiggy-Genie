-- Twiggy Genie Initial Schema (Idempotent)
-- Run in Supabase SQL Editor or via psql / DATABASE_URL

create extension if not exists pgcrypto;

-- 1. Users (web users + isolated eval users)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  password_hash text,
  name text not null default 'Twiggy User',
  city text not null check (city in ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai')),
  address text not null,
  lat double precision not null,
  lng double precision not null,
  diet text not null check (diet in ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens text[] not null default '{}',
  default_budget integer check (default_budget is null or default_budget > 0),
  is_eval boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_city on public.users (city);

-- 2. API & Session Bearer Tokens (hashed at rest with SHA-256)
create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text unique not null,
  kind text not null check (kind in ('session', 'mcp', 'eval')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_api_tokens_user_id on public.api_tokens (user_id);

-- 3. Restaurants (preserving dataset IDs R001..R120)
create table if not exists public.restaurants (
  id text primary key,
  name text not null,
  city text not null,
  cuisine text not null,
  description text not null,
  lat double precision not null,
  lng double precision not null,
  rating numeric(2,1) not null check (rating >= 0 and rating <= 5),
  open_hours text not null,
  is_open boolean not null,
  price_band smallint not null check (price_band between 1 and 4)
);

create index if not exists idx_restaurants_city_open on public.restaurants (city, is_open);
create index if not exists idx_restaurants_cuisine on public.restaurants (cuisine);

-- 4. Dishes (preserving dataset IDs D0001..D3000)
create table if not exists public.dishes (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  veg_type text not null check (veg_type in ('veg', 'egg', 'nonveg')),
  jain_friendly boolean not null,
  spice_level smallint not null check (spice_level between 0 and 5),
  allergens text[] not null default '{}',
  price integer not null check (price > 0),
  prep_minutes integer not null check (prep_minutes > 0),
  rating numeric(2,1) not null check (rating >= 0 and rating <= 5)
);

create index if not exists idx_dishes_restaurant_id on public.dishes (restaurant_id);
create index if not exists idx_dishes_veg_type on public.dishes (veg_type);
create index if not exists idx_dishes_price on public.dishes (price);
create index if not exists idx_dishes_allergens_gin on public.dishes using gin (allergens);

-- 5. Carts (one active single-restaurant cart per user)
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references public.users(id) on delete cascade,
  restaurant_id text references public.restaurants(id),
  updated_at timestamptz not null default now()
);

-- 6. Cart Items
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  dish_id text not null references public.dishes(id),
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price > 0),
  created_at timestamptz not null default now(),
  unique (cart_id, dish_id)
);

create index if not exists idx_cart_items_cart_id on public.cart_items (cart_id);

-- 7. Server-side Order Previews (confirmation_id gate)
create table if not exists public.order_previews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  restaurant_id text not null references public.restaurants(id),
  cart_snapshot jsonb not null,
  cart_fingerprint text not null,
  subtotal integer not null check (subtotal >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  total_amount integer not null check (total_amount > 0),
  delivery_address text not null,
  eta_minutes integer not null check (eta_minutes > 0),
  requires_high_value_confirm boolean not null default false,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_previews_user_id on public.order_previews (user_id, created_at desc);

-- 8. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  restaurant_id text not null references public.restaurants(id),
  confirmation_id uuid unique not null references public.order_previews(id),
  status text not null check (status in ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  subtotal integer not null check (subtotal >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  total_amount integer not null check (total_amount > 0),
  delivery_address text not null,
  eta_minutes integer not null check (eta_minutes > 0),
  cancel_reason text,
  placed_at timestamptz not null default now(),
  status_updated_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists idx_orders_user_id_placed_at on public.orders (user_id, placed_at desc);

-- 9. Order Items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  dish_id text not null references public.dishes(id),
  dish_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price > 0)
);

create index if not exists idx_order_items_order_id on public.order_items (order_id);

-- 10. Order Lifecycle Events (audit trail + SSE live tracker)
create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  note text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_events_order_id on public.order_events (order_id, created_at asc);

-- Enable Row-Level Security across all tables.
-- Server-side services use SUPABASE_SERVICE_ROLE_KEY (bypasses RLS strictly on server),
-- while private tables have zero anon/public access.
alter table public.users enable row level security;
alter table public.api_tokens enable row level security;
alter table public.restaurants enable row level security;
alter table public.dishes enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.order_previews enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;

drop policy if exists "Public read restaurants" on public.restaurants;
create policy "Public read restaurants"
  on public.restaurants for select
  using (true);

drop policy if exists "Public read dishes" on public.dishes;
create policy "Public read dishes"
  on public.dishes for select
  using (true);

-- Explicit privileges so Supabase service_role (and sb_secret_ keys) can manage all tables
grant usage on schema public to service_role, anon, authenticated;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.restaurants, public.dishes to anon, authenticated;
