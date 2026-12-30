-- Ravaluxe watch business manager.
-- Run this once in Supabase Dashboard > SQL Editor.
-- Creates new ravaluxe_* tables and a private media storage bucket.
-- Existing aashi_memories, aashi_reminders and tasks tables are not changed.

create extension if not exists pgcrypto;

create table if not exists public.ravaluxe_settings (
  id smallint primary key default 1 check (id = 1),
  markup_percent numeric(6,2) not null default 40 check (markup_percent >= 0 and markup_percent <= 1000),
  default_courier text,
  packing_box numeric(12,2) not null default 70 check (packing_box >= 0),
  packing_sticker numeric(12,2) not null default 20 check (packing_sticker >= 0),
  packing_bag numeric(12,2) not null default 22 check (packing_bag >= 0),
  packing_bubble numeric(12,2) not null default 10 check (packing_bubble >= 0),
  packing_flyer numeric(12,2) not null default 10 check (packing_flyer >= 0),
  packing_print numeric(12,2) not null default 5 check (packing_print >= 0),
  packing_tape numeric(12,2) not null default 2 check (packing_tape >= 0),
  updated_at timestamptz not null default now()
);

insert into public.ravaluxe_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.ravaluxe_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  contact_name text,
  phone text,
  whatsapp_group text,
  source text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_sourcing_entries (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.ravaluxe_suppliers(id) on delete set null,
  supplier_name text,
  raw_text text,
  source_date date,
  quoted_price numeric(12,2) check (quoted_price is null or quoted_price >= 0),
  availability_status text not null default 'not_checked'
    check (availability_status in ('not_checked','waiting_supplier','available','unavailable','price_changed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (char_length(sku) between 1 and 80),
  brand text,
  model text,
  title text not null check (char_length(title) between 1 and 240),
  supplier_id uuid references public.ravaluxe_suppliers(id) on delete set null,
  supplier_name text,
  sourcing_id uuid references public.ravaluxe_sourcing_entries(id) on delete set null,
  source_method text not null default 'order_first'
    check (source_method in ('order_first','stock_first')),
  status text not null default 'draft'
    check (status in ('draft','needs_review','ready_to_list','listed','out_of_stock','archived')),
  description text,
  confirmed_details text,
  unconfirmed_details text,
  supplier_quoted_price numeric(12,2) check (supplier_quoted_price is null or supplier_quoted_price >= 0),
  purchase_price numeric(12,2) check (purchase_price is null or purchase_price >= 0),
  qty_purchased integer not null default 0 check (qty_purchased >= 0),
  qty_available integer not null default 0 check (qty_available >= 0),
  qty_reserved integer not null default 0 check (qty_reserved >= 0),
  qty_sold integer not null default 0 check (qty_sold >= 0),
  qty_returned integer not null default 0 check (qty_returned >= 0),
  qty_damaged integer not null default 0 check (qty_damaged >= 0),
  qty_unavailable integer not null default 0 check (qty_unavailable >= 0),
  low_stock_threshold integer not null default 1 check (low_stock_threshold >= 0),
  public_notes text,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (qty_available + qty_reserved + qty_sold + qty_returned + qty_damaged + qty_unavailable <= qty_purchased)
);

create table if not exists public.ravaluxe_purchase_trips (
  id uuid primary key default gen_random_uuid(),
  title text,
  trip_date date not null default current_date,
  supplier_id uuid references public.ravaluxe_suppliers(id) on delete set null,
  supplier_name text,
  total_petrol numeric(12,2) not null default 0 check (total_petrol >= 0),
  extra_cost numeric(12,2) not null default 0 check (extra_cost >= 0),
  extra_cost_note text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_purchase_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.ravaluxe_purchase_trips(id) on delete cascade,
  product_id uuid references public.ravaluxe_products(id) on delete set null,
  product_name text not null check (char_length(product_name) between 1 and 240),
  sku text,
  qty integer not null default 1 check (qty >= 1),
  actual_unit_price numeric(12,2) not null default 0 check (actual_unit_price >= 0),
  quoted_unit_price numeric(12,2) check (quoted_unit_price is null or quoted_unit_price >= 0),
  stock_added boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  phone text not null unique check (char_length(phone) between 5 and 30),
  phone_display text,
  city text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique check (char_length(order_no) between 1 and 60),
  customer_id uuid references public.ravaluxe_customers(id) on delete set null,
  customer_name text not null check (char_length(customer_name) between 1 and 160),
  customer_phone text not null check (char_length(customer_phone) between 5 and 30),
  customer_phone_display text,
  customer_city text,
  customer_address text,
  source_channel text not null default 'whatsapp'
    check (source_channel in ('woocommerce','instagram','facebook','tiktok','daraz','olx','whatsapp','direct','other')),
  status text not null default 'new_inquiry'
    check (status in (
      'new_inquiry','waiting_customer_reply','advance_requested','advance_paid',
      'advance_declined','no_reply_after_advance_request','order_confirmed',
      'supplier_availability_to_confirm','supplier_confirmed','purchase_needed','purchased',
      'preparing_parcel','ready_for_courier','postex_booking_pending','booked',
      'awaiting_pickup','picked_up','in_transit','delivered','delivery_failed',
      'return_initiated','returned','cancelled'
    )),
  supplier_status text not null default 'to_confirm'
    check (supplier_status in ('not_needed','to_confirm','confirmed','unavailable')),
  purchase_status text not null default 'needed'
    check (purchase_status in ('not_needed','needed','purchased')),
  order_date date not null default current_date,
  expected_delivery_date date,
  notes text,
  customer_notes text,
  items_subtotal numeric(12,2) not null default 0 check (items_subtotal >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  delivery_charged numeric(12,2) not null default 0 check (delivery_charged >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  advance_status text not null default 'not_requested'
    check (advance_status in ('not_requested','requested','paid','declined','no_reply','not_required')),
  advance_requested_amount numeric(12,2) not null default 0 check (advance_requested_amount >= 0),
  advance_amount numeric(12,2) not null default 0 check (advance_amount >= 0),
  advance_requested_at date,
  advance_received_at date,
  cod_amount numeric(12,2) not null default 0 check (cod_amount >= 0),
  courier_name text,
  tracking_number text,
  booking_date date,
  pickup_status text not null default 'not_booked'
    check (pickup_status in ('not_booked','booking_pending','booked','awaiting_pickup','picked_up','in_transit','delivered','failed','return_initiated','returned')),
  pickup_date date,
  delivery_attempts integer not null default 0 check (delivery_attempts >= 0),
  delivered_at timestamptz,
  actual_courier_cost numeric(12,2) check (actual_courier_cost is null or actual_courier_cost >= 0),
  platform_fee numeric(12,2) not null default 0 check (platform_fee >= 0),
  payment_fee numeric(12,2) not null default 0 check (payment_fee >= 0),
  return_reattempt_cost numeric(12,2) not null default 0 check (return_reattempt_cost >= 0),
  other_cost numeric(12,2) not null default 0 check (other_cost >= 0),
  other_cost_note text,
  packaging_snapshot jsonb not null default '{}'::jsonb,
  packaging_total numeric(12,2) not null default 0 check (packaging_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ravaluxe_orders(id) on delete cascade,
  product_id uuid references public.ravaluxe_products(id) on delete set null,
  sku text,
  title text not null check (char_length(title) between 1 and 240),
  qty integer not null default 1 check (qty >= 1),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  purchase_status text not null default 'pending'
    check (purchase_status in ('pending','supplier_to_confirm','supplier_confirmed','purchase_needed','purchased','cancelled')),
  stock_state text not null default 'none'
    check (stock_state in ('none','reserved','sold','returned')),
  created_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ravaluxe_orders(id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_channel_listings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.ravaluxe_products(id) on delete cascade,
  channel text not null
    check (channel in ('woocommerce','instagram','facebook','tiktok','daraz','olx','publer')),
  status text not null default 'needs_review'
    check (status in ('content_ready','needs_review','approved','published','update_required','out_of_stock')),
  title text,
  description text,
  caption text,
  price numeric(12,2) check (price is null or price >= 0),
  media_notes text,
  listing_url text,
  notes text,
  woo_product_id bigint,
  woo_status text,
  last_synced_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, channel)
);

create table if not exists public.ravaluxe_content_drafts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.ravaluxe_products(id) on delete cascade,
  channel text not null check (channel in ('woocommerce','instagram','facebook','tiktok','daraz','olx','ads')),
  title text,
  description text,
  seo_title text,
  meta_description text,
  slug text,
  keywords text,
  alt_text text,
  caption text,
  video_script text,
  ad_copy text,
  hashtags text,
  missing_info text,
  source text not null default 'manual' check (source in ('ai','manual')),
  approved boolean not null default false,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.ravaluxe_products(id) on delete cascade,
  sourcing_id uuid references public.ravaluxe_sourcing_entries(id) on delete cascade,
  order_id uuid references public.ravaluxe_orders(id) on delete set null,
  usage text not null default 'other'
    check (usage in ('supplier_original','website_main','social_square','social_portrait','social_reel','marketplace','order_screenshot','other')),
  variant text not null default 'original' check (variant in ('original','edited','approved')),
  is_approved boolean not null default false,
  storage_path text,
  external_url text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  notes text,
  created_at timestamptz not null default now(),
  check (storage_path is not null or external_url is not null)
);

create table if not exists public.ravaluxe_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  platform text not null default 'meta' check (platform in ('meta','instagram','facebook','tiktok','google','other')),
  product_id uuid references public.ravaluxe_products(id) on delete set null,
  creative_notes text,
  start_date date,
  end_date date,
  budget numeric(12,2) not null default 0 check (budget >= 0),
  actual_spend numeric(12,2) not null default 0 check (actual_spend >= 0),
  inquiries integer not null default 0 check (inquiries >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_ad_allocations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ravaluxe_campaigns(id) on delete cascade,
  order_id uuid not null references public.ravaluxe_orders(id) on delete cascade,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  unique (campaign_id, order_id)
);

create table if not exists public.ravaluxe_reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  category text not null default 'other'
    check (category in ('customer_reply','supplier_check','purchase','packing','postex_booking','postex_pickup','delivery_failed','return','listing','other')),
  due_at timestamptz not null,
  notes text,
  status text not null default 'pending' check (status in ('pending','done','cancelled')),
  related_order_id uuid references public.ravaluxe_orders(id) on delete set null,
  related_product_id uuid references public.ravaluxe_products(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ravaluxe_activity_log (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  entity_type text,
  entity_id text,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists ravaluxe_sourcing_created_idx on public.ravaluxe_sourcing_entries (created_at desc);
create index if not exists ravaluxe_products_status_idx on public.ravaluxe_products (status);
create index if not exists ravaluxe_products_title_idx on public.ravaluxe_products (title);
create index if not exists ravaluxe_purchase_trips_date_idx on public.ravaluxe_purchase_trips (trip_date desc);
create index if not exists ravaluxe_purchase_items_trip_idx on public.ravaluxe_purchase_items (trip_id);
create index if not exists ravaluxe_orders_created_idx on public.ravaluxe_orders (created_at desc);
create index if not exists ravaluxe_orders_status_idx on public.ravaluxe_orders (status);
create index if not exists ravaluxe_orders_phone_idx on public.ravaluxe_orders (customer_phone);
create index if not exists ravaluxe_order_items_order_idx on public.ravaluxe_order_items (order_id);
create index if not exists ravaluxe_order_status_history_order_idx on public.ravaluxe_order_status_history (order_id, created_at desc);
create index if not exists ravaluxe_content_drafts_product_idx on public.ravaluxe_content_drafts (product_id, channel, version desc);
create index if not exists ravaluxe_media_product_idx on public.ravaluxe_media (product_id);
create index if not exists ravaluxe_media_sourcing_idx on public.ravaluxe_media (sourcing_id);
create index if not exists ravaluxe_reminders_due_idx on public.ravaluxe_reminders (due_at) where status = 'pending';
create index if not exists ravaluxe_activity_created_idx on public.ravaluxe_activity_log (created_at desc);

alter table public.ravaluxe_settings enable row level security;
alter table public.ravaluxe_suppliers enable row level security;
alter table public.ravaluxe_sourcing_entries enable row level security;
alter table public.ravaluxe_products enable row level security;
alter table public.ravaluxe_purchase_trips enable row level security;
alter table public.ravaluxe_purchase_items enable row level security;
alter table public.ravaluxe_customers enable row level security;
alter table public.ravaluxe_orders enable row level security;
alter table public.ravaluxe_order_items enable row level security;
alter table public.ravaluxe_order_status_history enable row level security;
alter table public.ravaluxe_channel_listings enable row level security;
alter table public.ravaluxe_content_drafts enable row level security;
alter table public.ravaluxe_media enable row level security;
alter table public.ravaluxe_campaigns enable row level security;
alter table public.ravaluxe_ad_allocations enable row level security;
alter table public.ravaluxe_reminders enable row level security;
alter table public.ravaluxe_activity_log enable row level security;

revoke all on table
  public.ravaluxe_settings,
  public.ravaluxe_suppliers,
  public.ravaluxe_sourcing_entries,
  public.ravaluxe_products,
  public.ravaluxe_purchase_trips,
  public.ravaluxe_purchase_items,
  public.ravaluxe_customers,
  public.ravaluxe_orders,
  public.ravaluxe_order_items,
  public.ravaluxe_order_status_history,
  public.ravaluxe_channel_listings,
  public.ravaluxe_content_drafts,
  public.ravaluxe_media,
  public.ravaluxe_campaigns,
  public.ravaluxe_ad_allocations,
  public.ravaluxe_reminders,
  public.ravaluxe_activity_log
from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.ravaluxe_settings,
  public.ravaluxe_suppliers,
  public.ravaluxe_sourcing_entries,
  public.ravaluxe_products,
  public.ravaluxe_purchase_trips,
  public.ravaluxe_purchase_items,
  public.ravaluxe_customers,
  public.ravaluxe_orders,
  public.ravaluxe_order_items,
  public.ravaluxe_order_status_history,
  public.ravaluxe_channel_listings,
  public.ravaluxe_content_drafts,
  public.ravaluxe_media,
  public.ravaluxe_campaigns,
  public.ravaluxe_ad_allocations,
  public.ravaluxe_reminders,
  public.ravaluxe_activity_log
to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ravaluxe-media',
  'ravaluxe-media',
  false,
  104857600,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm']
)
on conflict (id) do nothing;
