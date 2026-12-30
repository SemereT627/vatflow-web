-- VatFlow schema
-- Multi-tenant: every row scoped to a shop via shop_id, enforced by RLS.

create extension if not exists "pgcrypto";

-- ============================================================
-- SHOPS (tenants)
-- ============================================================
create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_name text not null,           -- printed on journal header, e.g. "Tadelech"
  business_name text not null,
  tin text,
  vat_rate numeric not null default 0.15 check (vat_rate >= 0 and vat_rate <= 1),
  created_at timestamptz not null default now()
);

-- ============================================================
-- PROFILES (users, linked to auth.users) — admins & sellers
-- ============================================================
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  full_name text not null,
  role text not null default 'seller' check (role in ('admin', 'seller')),
  created_at timestamptz not null default now()
);

-- ============================================================
-- UNITS (admin-manageable units of measure)
-- The XLSX template's Unit of Measure column just wants a plain ID 2-10
-- (2=KG ... 10=PC, 9=OTHER as a catch-all). export_code carries that ID;
-- units outside the template's own list export as 9 (OTHER).
-- ============================================================
create table units (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade, -- null = global default, available to every shop
  label text not null,             -- e.g. "Meter square"
  short_code text not null,        -- e.g. "M2" — shown in pickers and tables
  export_code smallint not null default 9 check (export_code between 2 and 10),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, short_code)
);

-- ============================================================
-- PRODUCTS (admin-managed catalog)
-- ============================================================
create table products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,
  unit_price_before_vat numeric not null check (unit_price_before_vat >= 0),
  unit_of_measure uuid not null references units(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  -- Sequence number the shop's physical VAT-registration machine assigned this product.
  -- Backfilled by the admin; not derived from created_at or any in-app ordering.
  machine_code integer,
  unique (shop_id, machine_code)
);

-- ============================================================
-- SALES (one row per VAT receipt)
-- ============================================================
create table sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  seller_id uuid not null references profiles(id),
  client_id text,                     -- client-generated UUID from the offline mobile queue; idempotency key for sync retries
  vat_category text not null default 'G' check (vat_category in ('G', 'S')),
  type_of_sale smallint not null default 1 check (type_of_sale in (1, 2, 3)),
  buyer_tin text,
  buyer_name text,
  sale_date date not null,            -- Gregorian, source of truth; convert to Ethiopian for display/export
  mrc_number text,
  vat_receipt_number text not null,
  created_at timestamptz not null default now(),
  -- Soft void: the receipt number was already handed to a buyer, so a mistake is voided
  -- (kept, excluded from totals/exports) rather than deleted outright.
  voided_at timestamptz,
  voided_reason text,
  voided_by uuid references profiles(id),
  -- Admin review of mobile receipts (migration 0002): set on insert by the
  -- sales_set_review_status trigger, never trusted from the client.
  review_status text not null default 'approved' check (review_status in ('pending', 'approved', 'rejected')),
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  unique (shop_id, vat_receipt_number),
  unique (shop_id, client_id)
);

-- ============================================================
-- SALE ITEMS (line items per receipt)
-- ============================================================
create table sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales(id) on delete cascade,
  product_id uuid references products(id),
  description text not null,          -- snapshot of product name at time of sale
  unit_of_measure uuid not null references units(id),
  quantity numeric not null check (quantity > 0),
  unit_price numeric not null check (unit_price >= 0),  -- before VAT
  total_value numeric not null,       -- quantity * unit_price
  vat numeric not null,               -- total_value * vat_rate
  value_after_vat numeric not null    -- total_value + vat
);

-- ============================================================
-- EXPORT TEMPLATE MAPPING (survives Ministry format changes without redeploy)
-- ============================================================
create table export_templates (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade, -- null = global default
  name text not null default 'ministry-default',
  columns jsonb not null,             -- ordered [{header, field, format?}]
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- RLS
-- ============================================================
alter table shops enable row level security;
alter table profiles enable row level security;
alter table units enable row level security;
alter table products enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table export_templates enable row level security;

create function auth_shop_id() returns uuid as $$
  select shop_id from profiles where id = auth.uid();
$$ language sql stable security definer;

create function auth_role() returns text as $$
  select role from profiles where id = auth.uid();
$$ language sql stable security definer;

create policy "shop members read own shop" on shops
  for select using (id = auth_shop_id());
create policy "admin update own shop" on shops
  for update using (id = auth_shop_id() and auth_role() = 'admin')
  with check (id = auth_shop_id() and auth_role() = 'admin');

create policy "profiles read own shop" on profiles
  for select using (shop_id = auth_shop_id());

create policy "units read own shop or global" on units
  for select using (shop_id = auth_shop_id() or shop_id is null);
create policy "admin manage units" on units
  for all using (shop_id = auth_shop_id() and auth_role() = 'admin')
  with check (shop_id = auth_shop_id() and auth_role() = 'admin');

create policy "products read own shop" on products
  for select using (shop_id = auth_shop_id());
create policy "admin manage products" on products
  for all using (shop_id = auth_shop_id() and auth_role() = 'admin')
  with check (shop_id = auth_shop_id() and auth_role() = 'admin');

create policy "sales read own shop" on sales
  for select using (shop_id = auth_shop_id());
create policy "sellers insert own shop sales" on sales
  for insert with check (shop_id = auth_shop_id() and seller_id = auth.uid());
create policy "admin update/delete sales" on sales
  for update using (shop_id = auth_shop_id() and auth_role() = 'admin');
create policy "admin delete sales" on sales
  for delete using (shop_id = auth_shop_id() and auth_role() = 'admin');

create policy "sale_items follow parent sale" on sale_items
  for select using (
    exists (select 1 from sales s where s.id = sale_id and s.shop_id = auth_shop_id())
  );
create policy "sellers insert sale_items for own sale" on sale_items
  for insert with check (
    exists (select 1 from sales s where s.id = sale_id and s.shop_id = auth_shop_id() and s.seller_id = auth.uid())
  );

create policy "export_templates read own or global" on export_templates
  for select using (shop_id = auth_shop_id() or shop_id is null);
create policy "admin manage export_templates" on export_templates
  for all using (shop_id = auth_shop_id() and auth_role() = 'admin')
  with check (shop_id = auth_shop_id() and auth_role() = 'admin');

-- ============================================================
-- Default units (global, shop_id null) — the template's own 2-10 list.
-- Shops can add their own (e.g. "M2") via the Products page; those always
-- export under export_code 9 (OTHER).
-- ============================================================
insert into units (shop_id, label, short_code, export_code) values
  (null, 'Kilogram', 'KG', 2),
  (null, 'Milliliter', 'ML', 3),
  (null, 'Gram', 'GM', 4),
  (null, 'Liter', 'LIT', 5),
  (null, 'Metric ton', 'MT', 6),
  (null, 'Pieces', 'PCS', 7),
  (null, 'Carton', 'CT', 8),
  (null, 'Other', 'OTHER', 9),
  (null, 'Piece', 'PC', 10);

-- ============================================================
-- Default Ministry export template (matches the current XLSX in use)
-- ============================================================
insert into export_templates (shop_id, name, columns) values (
  null,
  'ministry-default',
  '[
    {"header": "VAT CATEGORY", "field": "vat_category"},
    {"header": "CALENDAR TYPE", "field": "calendar_type"},
    {"header": "Types of Sale", "field": "type_of_sale"},
    {"header": "Buyer TIN", "field": "buyer_tin"},
    {"header": "Buyer name", "field": "buyer_name"},
    {"header": "Date of Sale", "field": "sale_date_ec", "format": "dd/mm/yyyy"},
    {"header": "MRC Number", "field": "mrc_number"},
    {"header": "Vat receipt number", "field": "vat_receipt_number"},
    {"header": "Description", "field": "description"},
    {"header": "Unit of Measure", "field": "unit_label"},
    {"header": "Quantity", "field": "quantity"},
    {"header": "Unit Price", "field": "unit_price"},
    {"header": "Total value", "field": "total_value"},
    {"header": "vat", "field": "vat"},
    {"header": "value after vat", "field": "value_after_vat"}
  ]'::jsonb
);

-- ============================================================
-- Two-step sign-in: admin writes need an aal2 session
-- (supabase/migrations/0001-mfa-admin-writes.sql)
-- ============================================================
create policy "admin writes need two-step sign-in (insert)" on shops as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on shops as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on shops as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

create policy "admin writes need two-step sign-in (insert)" on units as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on units as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on units as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

create policy "admin writes need two-step sign-in (insert)" on products as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on products as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on products as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

create policy "admin writes need two-step sign-in (insert)" on sales as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on sales as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on sales as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

create policy "admin writes need two-step sign-in (insert)" on sale_items as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on sale_items as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on sale_items as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

create policy "admin writes need two-step sign-in (insert)" on export_templates as restrictive
  for insert to authenticated with check (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (update)" on export_templates as restrictive
  for update to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin writes need two-step sign-in (delete)" on export_templates as restrictive
  for delete to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

-- ============================================================
-- Receipt review (supabase/migrations/0002-sale-review.sql)
-- ============================================================
create index sales_shop_review_status_idx on sales (shop_id, review_status);

create function set_sale_review_status() returns trigger as $$
begin
  -- client_id is the mobile offline-queue idempotency key, so it marks a
  -- mobile receipt. Admins' receipts never need review.
  if new.client_id is not null and coalesce(auth_role(), '') <> 'admin' then
    new.review_status := 'pending';
  else
    new.review_status := 'approved';
  end if;
  new.review_note := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger sales_set_review_status
  before insert on sales
  for each row execute function set_sale_review_status();

-- A seller fixes a rejected mobile receipt and sends it back for review.
-- One transaction: the lines are replaced and the status reset together,
-- so a failure can't leave a receipt with no lines. VAT is recomputed here
-- from the shop's rate (same rounding as calcLine in src/lib/vat.ts), so a
-- caller can't submit its own totals. The receipt number never changes.
create function resubmit_sale(
  p_sale_id uuid,
  p_buyer_name text,
  p_buyer_tin text,
  p_sale_date date,
  p_items jsonb  -- [{product_id, description, unit_of_measure, quantity, unit_price}]
) returns void as $$
declare
  v_sale sales%rowtype;
  v_rate numeric;
begin
  select * into v_sale from sales where id = p_sale_id for update;
  if not found or v_sale.seller_id <> auth.uid() then
    raise exception 'Receipt not found.';
  end if;
  if v_sale.review_status <> 'rejected' then
    raise exception 'Only receipts sent back for fixing can be resubmitted.';
  end if;
  if v_sale.voided_at is not null then
    raise exception 'This receipt was voided.';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where (i->>'quantity')::numeric <= 0 or (i->>'unit_price')::numeric < 0) then
    raise exception 'Quantities must be greater than 0 and prices can''t be negative.';
  end if;

  select vat_rate into v_rate from shops where id = v_sale.shop_id;

  update sales set
    buyer_name = nullif(trim(p_buyer_name), ''),
    buyer_tin = nullif(trim(p_buyer_tin), ''),
    sale_date = p_sale_date,
    review_status = 'pending',
    review_note = null,
    reviewed_by = null,
    reviewed_at = null
  where id = p_sale_id;

  delete from sale_items where sale_id = p_sale_id;

  insert into sale_items (sale_id, product_id, description, unit_of_measure, quantity, unit_price, total_value, vat, value_after_vat)
  select
    p_sale_id,
    nullif(i->>'product_id', '')::uuid,
    i->>'description',
    (i->>'unit_of_measure')::uuid,
    q.qty,
    q.price,
    round(q.qty * q.price, 2),
    round(round(q.qty * q.price, 2) * v_rate, 2),
    round(q.qty * q.price, 2) + round(round(q.qty * q.price, 2) * v_rate, 2)
  from jsonb_array_elements(p_items) i
  cross join lateral (select (i->>'quantity')::numeric as qty, (i->>'unit_price')::numeric as price) q;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function resubmit_sale(uuid, text, text, date, jsonb) from public, anon;
grant execute on function resubmit_sale(uuid, text, text, date, jsonb) to authenticated;

-- ============================================================
-- Security hardening (supabase/migrations/0003-security-hardening.sql)
-- ============================================================

-- 5 -------------------------------------------------------------------------
alter function auth_shop_id() set search_path = public;
alter function auth_role() set search_path = public;

-- 1, 2 ----------------------------------------------------------------------
create function create_sale(
  p_client_id text,          -- mobile offline-queue key; null from the web form
  p_vat_category text,
  p_type_of_sale smallint,
  p_buyer_tin text,
  p_buyer_name text,
  p_sale_date date,
  p_mrc_number text,
  p_vat_receipt_number text,
  p_items jsonb              -- [{product_id, description, unit_of_measure, quantity, unit_price}]
) returns uuid as $$
declare
  v_profile profiles%rowtype;
  v_rate numeric;
  v_sale_id uuid;
begin
  select * into v_profile from profiles where id = auth.uid();
  if not found then
    raise exception 'Not signed in.';
  end if;
  if v_profile.role = 'admin' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Two-step sign-in required.';
  end if;
  if coalesce(trim(p_vat_receipt_number), '') = '' then
    raise exception 'Receipt number is required.';
  end if;
  if p_sale_date is null or p_sale_date > (now() at time zone 'Africa/Addis_Ababa')::date + 1 then
    raise exception 'Sale date can''t be in the future.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'A receipt needs between 1 and 100 items.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where not ((i->>'quantity')::numeric > 0 and (i->>'quantity')::numeric < 1e9)
       or not ((i->>'unit_price')::numeric >= 0 and (i->>'unit_price')::numeric < 1e12)
       or coalesce(trim(i->>'description'), '') = ''
  ) then
    raise exception 'Each item needs a description, a quantity greater than 0 and a valid price.';
  end if;
  -- Products and units must belong to this shop (units may also be global).
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where (nullif(i->>'product_id', '') is not null and not exists (
             select 1 from products p where p.id = (i->>'product_id')::uuid and p.shop_id = v_profile.shop_id))
       or not exists (
             select 1 from units u where u.id = (i->>'unit_of_measure')::uuid
               and (u.shop_id = v_profile.shop_id or u.shop_id is null))
  ) then
    raise exception 'Unknown product or unit.';
  end if;

  select vat_rate into v_rate from shops where id = v_profile.shop_id;

  -- review_status is set by the sales_set_review_status trigger.
  insert into sales (shop_id, seller_id, client_id, vat_category, type_of_sale,
                     buyer_tin, buyer_name, sale_date, mrc_number, vat_receipt_number)
  values (v_profile.shop_id, v_profile.id, nullif(p_client_id, ''),
          coalesce(p_vat_category, 'G'), coalesce(p_type_of_sale, 1),
          nullif(trim(p_buyer_tin), ''), nullif(trim(p_buyer_name), ''), p_sale_date,
          nullif(trim(p_mrc_number), ''), trim(p_vat_receipt_number))
  returning id into v_sale_id;

  -- Same rounding as calcLine in src/lib/vat.ts.
  insert into sale_items (sale_id, product_id, description, unit_of_measure, quantity, unit_price, total_value, vat, value_after_vat)
  select
    v_sale_id,
    nullif(i->>'product_id', '')::uuid,
    trim(i->>'description'),
    (i->>'unit_of_measure')::uuid,
    q.qty,
    q.price,
    round(q.qty * q.price, 2),
    round(round(q.qty * q.price, 2) * v_rate, 2),
    round(q.qty * q.price, 2) + round(round(q.qty * q.price, 2) * v_rate, 2)
  from jsonb_array_elements(p_items) i
  cross join lateral (select (i->>'quantity')::numeric as qty, (i->>'unit_price')::numeric as price) q;

  return v_sale_id;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function create_sale(text, text, smallint, text, text, date, text, text, jsonb) from public, anon;
grant execute on function create_sale(text, text, smallint, text, text, date, text, text, jsonb) to authenticated;

drop policy "sellers insert own shop sales" on sales;
drop policy "sellers insert sale_items for own sale" on sale_items;

-- resubmit_sale: same NaN-proof bounds, item cap, and shop check on products/units.
create or replace function resubmit_sale(
  p_sale_id uuid,
  p_buyer_name text,
  p_buyer_tin text,
  p_sale_date date,
  p_items jsonb  -- [{product_id, description, unit_of_measure, quantity, unit_price}]
) returns void as $$
declare
  v_sale sales%rowtype;
  v_rate numeric;
begin
  select * into v_sale from sales where id = p_sale_id for update;
  if not found or v_sale.seller_id <> auth.uid() then
    raise exception 'Receipt not found.';
  end if;
  if v_sale.review_status <> 'rejected' then
    raise exception 'Only receipts sent back for fixing can be resubmitted.';
  end if;
  if v_sale.voided_at is not null then
    raise exception 'This receipt was voided.';
  end if;
  if p_sale_date is null or p_sale_date > (now() at time zone 'Africa/Addis_Ababa')::date + 1 then
    raise exception 'Sale date can''t be in the future.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'A receipt needs between 1 and 100 items.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where not ((i->>'quantity')::numeric > 0 and (i->>'quantity')::numeric < 1e9)
       or not ((i->>'unit_price')::numeric >= 0 and (i->>'unit_price')::numeric < 1e12)
  ) then
    raise exception 'Quantities must be greater than 0 and prices can''t be negative.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where (nullif(i->>'product_id', '') is not null and not exists (
             select 1 from products p where p.id = (i->>'product_id')::uuid and p.shop_id = v_sale.shop_id))
       or not exists (
             select 1 from units u where u.id = (i->>'unit_of_measure')::uuid
               and (u.shop_id = v_sale.shop_id or u.shop_id is null))
  ) then
    raise exception 'Unknown product or unit.';
  end if;

  select vat_rate into v_rate from shops where id = v_sale.shop_id;

  update sales set
    buyer_name = nullif(trim(p_buyer_name), ''),
    buyer_tin = nullif(trim(p_buyer_tin), ''),
    sale_date = p_sale_date,
    review_status = 'pending',
    review_note = null,
    reviewed_by = null,
    reviewed_at = null
  where id = p_sale_id;

  delete from sale_items where sale_id = p_sale_id;

  insert into sale_items (sale_id, product_id, description, unit_of_measure, quantity, unit_price, total_value, vat, value_after_vat)
  select
    p_sale_id,
    nullif(i->>'product_id', '')::uuid,
    i->>'description',
    (i->>'unit_of_measure')::uuid,
    q.qty,
    q.price,
    round(q.qty * q.price, 2),
    round(round(q.qty * q.price, 2) * v_rate, 2),
    round(q.qty * q.price, 2) + round(round(q.qty * q.price, 2) * v_rate, 2)
  from jsonb_array_elements(p_items) i
  cross join lateral (select (i->>'quantity')::numeric as qty, (i->>'unit_price')::numeric as price) q;
end;
$$ language plpgsql security definer set search_path = public;

-- 3 -------------------------------------------------------------------------
drop policy "sales read own shop" on sales;
create policy "sales read: admins whole shop, sellers own" on sales
  for select using (shop_id = auth_shop_id() and (auth_role() = 'admin' or seller_id = auth.uid()));

drop policy "sale_items follow parent sale" on sale_items;
create policy "sale_items follow parent sale" on sale_items
  for select using (
    exists (select 1 from sales s where s.id = sale_id and s.shop_id = auth_shop_id()
            and (auth_role() = 'admin' or s.seller_id = auth.uid()))
  );

-- 4 -------------------------------------------------------------------------
create policy "admin reads need two-step sign-in" on sales as restrictive
  for select to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');
create policy "admin reads need two-step sign-in" on sale_items as restrictive
  for select to authenticated using (auth_role() is distinct from 'admin' or (auth.jwt() ->> 'aal') = 'aal2');

-- ============================================================
-- TASS declarations (supabase/migrations/0004-tass-declarations.sql)
-- ============================================================
alter table shops
  add column mrc_number text check (mrc_number ~ '^[A-Z0-9]{10}$'),
  add column commodity_code integer check (commodity_code > 0);

create table purchases (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  seller_tin text not null check (seller_tin ~ '^\d{10}$'),
  seller_name text,
  receipt_number text not null check (receipt_number <> ''),
  receipt_date date not null,            -- Gregorian, like sales.sale_date
  mrc_number text check (mrc_number ~ '^[A-Z0-9]{10}$'), -- null for a handwritten receipt
  amount_before_vat numeric not null check (amount_before_vat > 0 and amount_before_vat < 1e12),
  vat numeric not null check (vat >= 0 and vat < 1e12),
  created_at timestamptz not null default now(),
  -- The same receipt number can come from two machines of one supplier.
  unique nulls not distinct (shop_id, seller_tin, mrc_number, receipt_number)
);

create index purchases_shop_date_idx on purchases (shop_id, receipt_date);

alter table purchases enable row level security;
revoke all on purchases from anon;
grant select, insert, update, delete on purchases to authenticated;
grant all on purchases to service_role;

create policy "admin manage purchases" on purchases
  for all to authenticated
  using (shop_id = auth_shop_id() and auth_role() = 'admin')
  with check (shop_id = auth_shop_id() and auth_role() = 'admin');
create policy "purchases need two-step sign-in" on purchases as restrictive
  for all to authenticated
  using ((auth.jwt() ->> 'aal') = 'aal2')
  with check ((auth.jwt() ->> 'aal') = 'aal2');

-- ============================================================
-- Purchases and stock (supabase/migrations/0005-purchases-stock.sql)
-- ============================================================
-- Stock is never stored: it is always approved purchases + corrections
-- - approved sales, so voiding or fixing a receipt corrects it by itself.
-- A product is tracked only once stock_from is set; until then it sells freely.

alter table products add column stock_from date;

-- Adds approval to the purchases table of 0004. Receipts already in it have no item
-- lines: they stay approved, stay in the TASS file and add nothing to stock.
alter table purchases
  add column prices_include_vat boolean not null default false, -- about unit_cost; amount_before_vat never does
  add column status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  add column review_note text,
  add column reviewed_by uuid references profiles(id),
  add column reviewed_at timestamptz,
  add column created_by uuid references profiles(id);           -- null: entered before this migration
alter table purchases alter column status set default 'pending';

-- One supplier receipt is entered once; a rejected one can be entered again.
alter table purchases drop constraint purchases_shop_id_seller_tin_mrc_number_receipt_number_key;
create unique index purchases_receipt_once_idx
  on purchases (shop_id, seller_tin, mrc_number, receipt_number) nulls not distinct
  where status <> 'rejected';

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  product_id uuid references products(id),  -- may be empty until approval
  description text not null,                -- as printed on the receipt
  quantity numeric not null check (quantity > 0),      -- in the product's own unit
  unit_cost numeric not null check (unit_cost >= 0)    -- as printed, see prices_include_vat
);

-- Append-only: a wrong correction is fixed by another one.
create table stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  product_id uuid not null references products(id),
  quantity numeric not null check (quantity <> 0),
  reason text not null,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create index purchase_items_purchase_idx on purchase_items (purchase_id);
create index purchase_items_product_idx on purchase_items (product_id);
create index stock_adjustments_product_idx on stock_adjustments (product_id);
create index if not exists sale_items_product_idx on sale_items (product_id);

-- Admins read (these hold cost prices); all writes go through the functions below.
alter table purchase_items enable row level security;
alter table stock_adjustments enable row level security;

drop policy "admin manage purchases" on purchases;
revoke insert, update, delete on purchases from authenticated;
create policy "admins read own shop purchases" on purchases
  for select to authenticated
  using (shop_id = auth_shop_id() and auth_role() = 'admin');
create policy "purchase_items follow parent purchase" on purchase_items
  for select to authenticated
  using (exists (select 1 from purchases p where p.id = purchase_id));
create policy "admins read own shop stock_adjustments" on stock_adjustments
  for select to authenticated
  using (shop_id = auth_shop_id() and auth_role() = 'admin' and (auth.jwt() ->> 'aal') = 'aal2');

-- Figures per tracked product in the caller's shop. Sellers may call it: no costs.
create function product_stock() returns table (
  product_id uuid, name text, unit text, stock_from date,
  bought numeric, adjusted numeric, sold numeric, waiting numeric,
  left_quantity numeric, available numeric
) as $$
  select p.id, p.name, u.short_code, p.stock_from,
         b.qty, a.qty, s.sold, s.waiting,
         b.qty + a.qty - s.sold, b.qty + a.qty - s.sold - s.waiting
  from products p
  join units u on u.id = p.unit_of_measure
  cross join lateral (
    select coalesce(sum(i.quantity), 0) as qty
    from purchase_items i join purchases r on r.id = i.purchase_id
    where i.product_id = p.id and r.status = 'approved') b
  cross join lateral (
    select coalesce(sum(j.quantity), 0) as qty from stock_adjustments j where j.product_id = p.id) a
  cross join lateral (
    select coalesce(sum(i.quantity) filter (where r.review_status = 'approved'), 0) as sold,
           coalesce(sum(i.quantity) filter (where r.review_status <> 'approved'), 0) as waiting
    from sale_items i join sales r on r.id = i.sale_id
    where i.product_id = p.id and r.voided_at is null and r.sale_date >= p.stock_from) s
  where p.shop_id = auth_shop_id()
    and p.stock_from is not null
    and (auth_role() <> 'admin' or (auth.jwt() ->> 'aal') = 'aal2')
  order by p.name;
$$ language sql stable security definer set search_path = public;

-- Null when stock covers the sale, otherwise a message naming the short items.
-- p_count_waiting: also set aside what other unapproved receipts have claimed.
create function stock_shortage(p_sale_id uuid, p_sale_date date, p_count_waiting boolean)
returns text as $$
declare
  v_message text;
begin
  -- Serialises sales of the same product, so two sellers can't both take the
  -- last one. NO KEY UPDATE: a plain FOR UPDATE would deadlock with the
  -- foreign-key locks both already hold from inserting their lines.
  perform 1 from products
  where id in (select product_id from sale_items where sale_id = p_sale_id)
    and stock_from is not null
  order by id
  for no key update;

  -- Quantities are only comparable in the product's own unit: 5 cartons aren't 5 pieces.
  select string_agg(distinct format('%s: sold in a different unit than its stock', p.name), '; ')
  into v_message
  from sale_items i join products p on p.id = i.product_id
  where i.sale_id = p_sale_id and p.stock_from is not null and p_sale_date >= p.stock_from
    and i.unit_of_measure <> p.unit_of_measure;
  if v_message is not null then
    return v_message;
  end if;

  select string_agg(format('%s: %s needed, %s available', x.name, trim_scale(x.needed), trim_scale(x.have)), '; ' order by x.name)
  into v_message
  from (
    select p.name, n.needed,
      coalesce((select sum(i.quantity) from purchase_items i join purchases r on r.id = i.purchase_id
                where i.product_id = p.id and r.status = 'approved'), 0)
      + coalesce((select sum(j.quantity) from stock_adjustments j where j.product_id = p.id), 0)
      - coalesce((select sum(i.quantity) from sale_items i join sales r on r.id = i.sale_id
                  where i.product_id = p.id and r.id <> p_sale_id and r.voided_at is null
                    and r.sale_date >= p.stock_from
                    and (r.review_status = 'approved' or p_count_waiting)), 0) as have
    from (select product_id, sum(quantity) as needed from sale_items
          where sale_id = p_sale_id group by product_id) n
    join products p on p.id = n.product_id
    where p.stock_from is not null and p_sale_date >= p.stock_from
  ) x
  where x.needed > x.have;

  return v_message;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function create_sale(
  p_client_id text,          -- mobile offline-queue key; null from the web form
  p_vat_category text,
  p_type_of_sale smallint,
  p_buyer_tin text,
  p_buyer_name text,
  p_sale_date date,
  p_mrc_number text,
  p_vat_receipt_number text,
  p_items jsonb              -- [{product_id, description, unit_of_measure, quantity, unit_price}]
) returns uuid as $$
declare
  v_profile profiles%rowtype;
  v_rate numeric;
  v_sale_id uuid;
begin
  select * into v_profile from profiles where id = auth.uid();
  if not found then
    raise exception 'Not signed in.';
  end if;
  if v_profile.role = 'admin' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Two-step sign-in required.';
  end if;
  if coalesce(trim(p_vat_receipt_number), '') = '' then
    raise exception 'Receipt number is required.';
  end if;
  if p_sale_date is null or p_sale_date > (now() at time zone 'Africa/Addis_Ababa')::date + 1 then
    raise exception 'Sale date can''t be in the future.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'A receipt needs between 1 and 100 items.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where not ((i->>'quantity')::numeric > 0 and (i->>'quantity')::numeric < 1e9)
       or not ((i->>'unit_price')::numeric >= 0 and (i->>'unit_price')::numeric < 1e12)
       or coalesce(trim(i->>'description'), '') = ''
  ) then
    raise exception 'Each item needs a description, a quantity greater than 0 and a valid price.';
  end if;
  -- Products and units must belong to this shop (units may also be global).
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where (nullif(i->>'product_id', '') is not null and not exists (
             select 1 from products p where p.id = (i->>'product_id')::uuid and p.shop_id = v_profile.shop_id))
       or not exists (
             select 1 from units u where u.id = (i->>'unit_of_measure')::uuid
               and (u.shop_id = v_profile.shop_id or u.shop_id is null))
  ) then
    raise exception 'Unknown product or unit.';
  end if;

  select vat_rate into v_rate from shops where id = v_profile.shop_id;

  -- review_status is set by the sales_set_review_status trigger.
  insert into sales (shop_id, seller_id, client_id, vat_category, type_of_sale,
                     buyer_tin, buyer_name, sale_date, mrc_number, vat_receipt_number)
  values (v_profile.shop_id, v_profile.id, nullif(p_client_id, ''),
          coalesce(p_vat_category, 'G'), coalesce(p_type_of_sale, 1),
          nullif(trim(p_buyer_tin), ''), nullif(trim(p_buyer_name), ''), p_sale_date,
          nullif(trim(p_mrc_number), ''), trim(p_vat_receipt_number))
  returning id into v_sale_id;

  -- Same rounding as calcLine in src/lib/vat.ts.
  insert into sale_items (sale_id, product_id, description, unit_of_measure, quantity, unit_price, total_value, vat, value_after_vat)
  select
    v_sale_id,
    nullif(i->>'product_id', '')::uuid,
    trim(i->>'description'),
    (i->>'unit_of_measure')::uuid,
    q.qty,
    q.price,
    round(q.qty * q.price, 2),
    round(round(q.qty * q.price, 2) * v_rate, 2),
    round(q.qty * q.price, 2) + round(round(q.qty * q.price, 2) * v_rate, 2)
  from jsonb_array_elements(p_items) i
  cross join lateral (select (i->>'quantity')::numeric as qty, (i->>'unit_price')::numeric as price) q;

  -- Short on stock: keep the receipt (it was already issued, so the VAT report
  -- needs it) but hold it for an admin. Phone receipts are pending already.
  -- So is a seller's receipt from an earlier day: usually just sent late, but the
  -- date is typed by hand, and one before tracking began would skip the stock check.
  if stock_shortage(v_sale_id, p_sale_date, true) is not null
     or (v_profile.role <> 'admin' and p_sale_date < (now() at time zone 'Africa/Addis_Ababa')::date) then
    update sales set review_status = 'pending' where id = v_sale_id;
  end if;

  return v_sale_id;
end;
$$ language plpgsql security definer set search_path = public;

-- On the table, so no update path can skip it.
create function check_sale_stock() returns trigger as $$
declare
  v_short text;
begin
  if new.review_status <> 'approved' or new.voided_at is not null
     or (old.review_status = 'approved' and old.voided_at is null) then
    return new;
  end if;
  v_short := stock_shortage(new.id, new.sale_date, old.voided_at is not null);
  if v_short is null then
    return new;
  end if;
  if old.voided_at is not null then
    new.review_status := 'pending';  -- restored, but short: hold it for review
    return new;
  end if;
  raise exception 'Not enough stock, or the wrong unit. %. Correct the stock, or send the receipt back.', v_short;
end;
$$ language plpgsql security definer set search_path = public;

create trigger sales_check_stock
  before update of review_status, voided_at on sales
  for each row execute function check_sale_stock();

-- Recorded quantities are in the product's unit; changing it would change their meaning.
create function keep_tracked_unit() returns trigger as $$
begin
  if old.stock_from is not null and new.unit_of_measure <> old.unit_of_measure then
    raise exception 'This product has stock, so its unit can''t be changed. Create a new product instead.';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger products_keep_tracked_unit
  before update of unit_of_measure on products
  for each row execute function keep_tracked_unit();

create function require_admin() returns profiles as $$
declare
  v_profile profiles%rowtype;
begin
  select * into v_profile from profiles where id = auth.uid();
  if not found or v_profile.role <> 'admin' then
    raise exception 'Only admins can manage purchases and stock.';
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Two-step sign-in required.';
  end if;
  return v_profile;
end;
$$ language plpgsql stable security definer set search_path = public;

-- Adds a receipt (p_purchase_id null) or replaces one. With items it waits for approval;
-- without, it is only a VAT record and is approved as it is. Empty amounts are worked
-- out from the items. Stock that was approved can't be edited: reject it and enter it again.
create function save_purchase(
  p_purchase_id uuid,
  p_seller_tin text,
  p_seller_name text,
  p_receipt_number text,
  p_receipt_date date,
  p_mrc_number text,
  p_prices_include_vat boolean,
  p_amount_before_vat numeric,
  p_vat numeric,
  p_items jsonb  -- [{product_id, description, quantity, unit_cost}], may be empty
) returns uuid as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_old purchases%rowtype;
  v_rate numeric;
  v_sum numeric;
  v_amount numeric := p_amount_before_vat;
  v_vat numeric := p_vat;
  v_has_items boolean;
  v_id uuid;
begin
  if coalesce(trim(p_seller_tin), '') !~ '^\d{10}$' then
    raise exception 'A TIN has 10 digits. Keep the zeros in front.';
  end if;
  if coalesce(trim(p_receipt_number), '') = '' then
    raise exception 'Enter the receipt number.';
  end if;
  if coalesce(trim(p_mrc_number), '') !~* '^([A-Z0-9]{10})?$' then
    raise exception 'An MRC has 10 letters and digits, e.g. ABC0012345.';
  end if;
  if p_receipt_date is null or p_receipt_date > (now() at time zone 'Africa/Addis_Ababa')::date then
    raise exception 'The date can''t be in the future.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then
    raise exception 'A receipt can have up to 200 items.';
  end if;
  v_has_items := jsonb_array_length(p_items) > 0;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where ((i->>'quantity')::numeric > 0 and (i->>'quantity')::numeric < 1e9) is not true
       or ((i->>'unit_cost')::numeric >= 0 and (i->>'unit_cost')::numeric < 1e12) is not true
       or coalesce(trim(i->>'description'), '') = ''
  ) then
    raise exception 'Each item needs a name, a quantity greater than 0 and a valid cost.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where nullif(i->>'product_id', '') is not null and not exists (
      select 1 from products p where p.id = (i->>'product_id')::uuid and p.shop_id = v_profile.shop_id)
  ) then
    raise exception 'Unknown product.';
  end if;

  select vat_rate into v_rate from shops where id = v_profile.shop_id;
  if v_amount is null and v_has_items then
    select round(sum((i->>'quantity')::numeric * (i->>'unit_cost')::numeric), 2) into v_sum
    from jsonb_array_elements(p_items) i;
    if p_prices_include_vat then
      v_amount := round(v_sum / (1 + v_rate), 2);
      v_vat := coalesce(v_vat, v_sum - v_amount);
    else
      v_amount := v_sum;
    end if;
  end if;
  v_vat := coalesce(v_vat, round(v_amount * v_rate, 2));
  if (v_amount > 0 and v_amount < 1e12) is not true then
    raise exception 'Enter an amount greater than zero.';
  end if;
  if (v_vat >= 0 and v_vat < 1e12) is not true then
    raise exception 'Enter the VAT, or leave it empty.';
  end if;

  if p_purchase_id is null then
    insert into purchases (shop_id, seller_tin, seller_name, receipt_number, receipt_date, mrc_number,
                           prices_include_vat, amount_before_vat, vat, status, created_by)
    values (v_profile.shop_id, trim(p_seller_tin), nullif(trim(p_seller_name), ''), upper(trim(p_receipt_number)),
            p_receipt_date, nullif(upper(trim(p_mrc_number)), ''), coalesce(p_prices_include_vat, false),
            v_amount, v_vat, case when v_has_items then 'pending' else 'approved' end, v_profile.id)
    returning id into v_id;
  else
    select * into v_old from purchases
    where id = p_purchase_id and shop_id = v_profile.shop_id for update;
    if not found then
      raise exception 'Purchase not found.';
    end if;
    if v_old.status = 'rejected'
       or (v_old.status = 'approved' and exists (select 1 from purchase_items where purchase_id = p_purchase_id)) then
      raise exception 'This purchase can''t be edited any more. Reject it and enter it again.';
    end if;
    update purchases set
      seller_tin = trim(p_seller_tin), seller_name = nullif(trim(p_seller_name), ''),
      receipt_number = upper(trim(p_receipt_number)), receipt_date = p_receipt_date,
      mrc_number = nullif(upper(trim(p_mrc_number)), ''), prices_include_vat = coalesce(p_prices_include_vat, false),
      amount_before_vat = v_amount, vat = v_vat, status = case when v_has_items then 'pending' else 'approved' end
    where id = p_purchase_id;
    delete from purchase_items where purchase_id = p_purchase_id;
    v_id := p_purchase_id;
  end if;

  insert into purchase_items (purchase_id, product_id, description, quantity, unit_cost)
  select v_id, nullif(i->>'product_id', '')::uuid, trim(i->>'description'),
         (i->>'quantity')::numeric, (i->>'unit_cost')::numeric
  from jsonb_array_elements(p_items) i;

  return v_id;
exception when unique_violation then
  raise exception 'Receipt % from this supplier is already recorded.', upper(trim(p_receipt_number));
end;
$$ language plpgsql security definer set search_path = public;

-- For receipts entered by mistake. Approved stock has to be rejected first, with a reason.
create function delete_purchase(p_purchase_id uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_status text;
begin
  select status into v_status from purchases
  where id = p_purchase_id and shop_id = v_profile.shop_id for update;
  if not found then
    raise exception 'Purchase not found.';
  end if;
  if v_status = 'approved' and exists (select 1 from purchase_items where purchase_id = p_purchase_id) then
    raise exception 'This purchase is in stock. Reject it first.';
  end if;
  delete from purchases where id = p_purchase_id;
end;
$$ language plpgsql security definer set search_path = public;

create function approve_purchase(p_purchase_id uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_purchase purchases%rowtype;
begin
  select * into v_purchase from purchases
  where id = p_purchase_id and shop_id = v_profile.shop_id for update;
  if not found then
    raise exception 'Purchase not found.';
  end if;
  if v_purchase.status <> 'pending' then
    raise exception 'This purchase isn''t waiting for review any more.';
  end if;
  if exists (select 1 from purchase_items where purchase_id = p_purchase_id and product_id is null) then
    raise exception 'Match every item to a product first.';
  end if;

  update purchases set status = 'approved', review_note = null, reviewed_by = v_profile.id, reviewed_at = now()
  where id = p_purchase_id;
  -- Tracking starts the day the item's first receipt was entered.
  update products set stock_from = (v_purchase.created_at at time zone 'Africa/Addis_Ababa')::date
  where stock_from is null
    and id in (select product_id from purchase_items where purchase_id = p_purchase_id);
end;
$$ language plpgsql security definer set search_path = public;

-- Works on approved purchases too: that takes their stock back out.
create function reject_purchase(p_purchase_id uuid, p_note text) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
begin
  if coalesce(trim(p_note), '') = '' then
    raise exception 'A reason is required to reject a purchase.';
  end if;
  update purchases set status = 'rejected', review_note = trim(p_note), reviewed_by = v_profile.id, reviewed_at = now()
  where id = p_purchase_id and shop_id = v_profile.shop_id and status <> 'rejected';
  if not found then
    raise exception 'Purchase not found, or already rejected.';
  end if;
  -- Nothing else backs these items: stop tracking, so they sell freely again.
  update products p set stock_from = null
  where p.id in (select product_id from purchase_items where purchase_id = p_purchase_id)
    and not exists (select 1 from purchase_items i join purchases r on r.id = i.purchase_id
                    where i.product_id = p.id and r.status = 'approved')
    and not exists (select 1 from stock_adjustments a where a.product_id = p.id);
end;
$$ language plpgsql security definer set search_path = public;

create function adjust_stock(p_product_id uuid, p_quantity numeric, p_reason text) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_from date;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required to correct stock.';
  end if;
  if (p_quantity <> 0 and abs(p_quantity) < 1e9) is not true then
    raise exception 'Enter a quantity other than 0.';
  end if;
  select stock_from into v_from from products
  where id = p_product_id and shop_id = v_profile.shop_id for no key update;
  if not found then
    raise exception 'Unknown product.';
  end if;
  if v_from is null and p_quantity < 0 then
    raise exception 'This product has no stock yet. Add stock first.';
  end if;

  insert into stock_adjustments (shop_id, product_id, quantity, reason, created_by)
  values (v_profile.shop_id, p_product_id, p_quantity, trim(p_reason), v_profile.id);
  update products set stock_from = (now() at time zone 'Africa/Addis_Ababa')::date
  where id = p_product_id and stock_from is null;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function stock_shortage(uuid, date, boolean) from public, anon, authenticated;
revoke execute on function require_admin() from public, anon, authenticated;
revoke execute on function product_stock() from public, anon;
revoke execute on function save_purchase(uuid, text, text, text, date, text, boolean, numeric, numeric, jsonb) from public, anon;
revoke execute on function delete_purchase(uuid) from public, anon;
revoke execute on function approve_purchase(uuid) from public, anon;
revoke execute on function reject_purchase(uuid, text) from public, anon;
revoke execute on function adjust_stock(uuid, numeric, text) from public, anon;
grant execute on function product_stock() to authenticated;
grant execute on function save_purchase(uuid, text, text, text, date, text, boolean, numeric, numeric, jsonb) to authenticated;
grant execute on function delete_purchase(uuid) to authenticated;
grant execute on function approve_purchase(uuid) to authenticated;
grant execute on function reject_purchase(uuid, text) to authenticated;
grant execute on function adjust_stock(uuid, numeric, text) to authenticated;

-- ============================================================
-- Item name matching (supabase/migrations/0006-name-matching.sql)
-- ============================================================
-- The app suggests names that look alike (src/lib/match.ts); an admin decides
-- once, and the decision is remembered here.

create function name_key(p_name text) returns text as $$
  select lower(regexp_replace(trim(p_name), '\s+', ' ', 'g'));
$$ language sql immutable set search_path = public;

create table name_decisions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,                                        -- as written on the receipt
  product_id uuid references products(id) on delete cascade, -- null: not a stock item at all
  is_same boolean not null,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  check (product_id is not null or not is_same)
);
-- A name means one product at most.
create unique index name_decisions_same_idx on name_decisions (shop_id, name_key(name)) where is_same;
create index name_decisions_product_idx on name_decisions (product_id);

alter table name_decisions enable row level security;
create policy "admins read own shop name_decisions" on name_decisions
  for select to authenticated
  using (shop_id = auth_shop_id() and auth_role() = 'admin' and (auth.jwt() ->> 'aal') = 'aal2');

-- Set on a duplicate product that was joined into another one. Phones may still
-- send the old id, so its sales are redirected rather than refused.
-- The shop is part of the key, so a product can't point into another shop.
alter table products add constraint products_shop_id_id_key unique (shop_id, id);
alter table products add column merged_into uuid;
alter table products add constraint products_merged_into_fkey
  foreign key (shop_id, merged_into) references products (shop_id, id);
alter table products add constraint products_merged_inactive check (merged_into is null or not is_active);

-- Runs before create_sale checks stock, so a known misspelling can't skip the check.
create function resolve_sale_item_product() returns trigger as $$
declare
  v_id uuid;
begin
  if new.product_id is not null then
    -- key share: waits for a merge in progress and then sees its result.
    select coalesce(p.merged_into, p.id) into v_id
    from products p join sales s on s.shop_id = p.shop_id
    where p.id = new.product_id and s.id = new.sale_id
    for key share of p;
    if not found then
      raise exception 'Unknown product.';
    end if;
  else
    select p.id into v_id
    from sales s
    join products p on p.shop_id = s.shop_id and p.merged_into is null and p.unit_of_measure = new.unit_of_measure
    left join name_decisions d on d.product_id = p.id and d.is_same and name_key(d.name) = name_key(new.description)
    where s.id = new.sale_id and (d.id is not null or name_key(p.name) = name_key(new.description))
    order by (d.id is not null) desc, p.is_active desc, p.created_at
    limit 1;
  end if;
  new.product_id := coalesce(v_id, new.product_id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger sale_items_resolve_product
  before insert on sale_items
  for each row execute function resolve_sale_item_product();

create function remember_name(p_admin profiles, p_name text, p_product_id uuid, p_is_same boolean) returns void as $$
  delete from name_decisions
  where shop_id = p_admin.shop_id and name_key(name) = name_key(p_name)
    and (product_id is not distinct from p_product_id or (p_is_same and (is_same or product_id is null)));
  insert into name_decisions (shop_id, name, product_id, is_same, created_by)
  values (p_admin.shop_id, trim(p_name), p_product_id, p_is_same, p_admin.id);
$$ language sql security definer set search_path = public;

-- Names on receipts that no product is linked to yet. Row level security applies.
-- Old sales can't affect stock, so only those since tracking began are listed.
create function unmatched_names() returns table (
  name text, unit_id uuid, unit text, on_purchases bigint, on_sales bigint
) as $$
  select min(x.name), x.unit_id, u.short_code,
         count(*) filter (where x.is_purchase), count(*) filter (where not x.is_purchase)
  from (
    select i.description as name, null::uuid as unit_id, true as is_purchase
    from purchase_items i join purchases p on p.id = i.purchase_id
    where i.product_id is null and p.status = 'pending' and p.shop_id = auth_shop_id()
    union all
    select i.description, i.unit_of_measure, false
    from sale_items i join sales s on s.id = i.sale_id
    where i.product_id is null and s.voided_at is null and s.shop_id = auth_shop_id()
      and s.sale_date >= (select min(stock_from) from products where shop_id = auth_shop_id())
      and not exists (select 1 from name_decisions d where d.shop_id = s.shop_id
                      and d.product_id is null and name_key(d.name) = name_key(i.description))
  ) x
  left join units u on u.id = x.unit_id
  group by name_key(x.name), x.unit_id, u.short_code
  order by 1;
$$ language sql stable set search_path = public;

-- "Same item": remembers it and links the receipts already waiting.
create function match_name(p_name text, p_product_id uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_unit uuid;
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'A name is required.';
  end if;
  select unit_of_measure into v_unit from products
  where id = p_product_id and shop_id = v_profile.shop_id and merged_into is null for key share;
  if not found then
    raise exception 'Unknown product.';
  end if;

  perform remember_name(v_profile, p_name, p_product_id, true);
  update purchase_items i set product_id = p_product_id
  from purchases p
  where p.id = i.purchase_id and p.shop_id = v_profile.shop_id and p.status = 'pending'
    and i.product_id is null and name_key(i.description) = name_key(p_name);
  -- Only lines in the product's own unit: 5 cartons aren't 5 pieces.
  update sale_items i set product_id = p_product_id
  from sales s
  where s.id = i.sale_id and s.shop_id = v_profile.shop_id
    and i.product_id is null and i.unit_of_measure = v_unit and name_key(i.description) = name_key(p_name);
end;
$$ language plpgsql security definer set search_path = public;

-- "Different item": never suggest this pair again. Without a product: not a stock item.
create function keep_names_apart(p_name text, p_product_id uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'A name is required.';
  end if;
  if p_product_id is not null
     and not exists (select 1 from products where id = p_product_id and shop_id = v_profile.shop_id) then
    raise exception 'Unknown product.';
  end if;
  perform remember_name(v_profile, p_name, p_product_id, false);
end;
$$ language plpgsql security definer set search_path = public;

-- Two products that are really one: everything moves to p_keep. Receipts keep the
-- name and price printed on them, so the VAT report doesn't change.
create function merge_products(p_keep uuid, p_drop uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_keep products%rowtype;
  v_drop products%rowtype;
begin
  if p_keep = p_drop then
    raise exception 'Choose two different products.';
  end if;
  -- FOR UPDATE: waits for sales of either product that are being saved right now.
  perform 1 from products where id in (p_keep, p_drop) order by id for update;
  select * into v_keep from products where id = p_keep and shop_id = v_profile.shop_id and merged_into is null;
  if not found then
    raise exception 'Unknown product.';
  end if;
  select * into v_drop from products where id = p_drop and shop_id = v_profile.shop_id and merged_into is null;
  if not found then
    raise exception 'Unknown product.';
  end if;
  if v_keep.unit_of_measure <> v_drop.unit_of_measure then
    raise exception 'These products use different units, so their quantities can''t be added together.';
  end if;

  update sale_items set product_id = p_keep where product_id = p_drop;
  update purchase_items set product_id = p_keep where product_id = p_drop;
  update stock_adjustments set product_id = p_keep where product_id = p_drop;

  -- Names known for the duplicate now mean the kept product.
  delete from name_decisions k where k.product_id = p_keep
    and exists (select 1 from name_decisions d where d.product_id = p_drop and d.is_same and name_key(d.name) = name_key(k.name));
  delete from name_decisions where product_id = p_drop and not is_same;
  update name_decisions set product_id = p_keep where product_id = p_drop;
  perform remember_name(v_profile, v_drop.name, p_keep, true);

  update products set merged_into = p_keep, is_active = false, stock_from = null where id = p_drop;
  update products set merged_into = p_keep where merged_into = p_drop;
  update products set stock_from = least(v_keep.stock_from, v_drop.stock_from) where id = p_keep;
end;
$$ language plpgsql security definer set search_path = public;

-- As in 0005, plus: approving a receipt remembers how the supplier spells each item.
create or replace function approve_purchase(p_purchase_id uuid) returns void as $$
declare
  v_profile profiles%rowtype := require_admin();
  v_purchase purchases%rowtype;
begin
  select * into v_purchase from purchases
  where id = p_purchase_id and shop_id = v_profile.shop_id for update;
  if not found then
    raise exception 'Purchase not found.';
  end if;
  if v_purchase.status <> 'pending' then
    raise exception 'This purchase isn''t waiting for review any more.';
  end if;
  if exists (select 1 from purchase_items where purchase_id = p_purchase_id and product_id is null) then
    raise exception 'Match every item to a product first.';
  end if;

  update purchases set status = 'approved', review_note = null, reviewed_by = v_profile.id, reviewed_at = now()
  where id = p_purchase_id;
  -- Tracking starts the day the item's first receipt was entered.
  update products set stock_from = (v_purchase.created_at at time zone 'Africa/Addis_Ababa')::date
  where stock_from is null
    and id in (select product_id from purchase_items where purchase_id = p_purchase_id);
  -- Skipped when the name is itself a product's name, or stands for two items on this receipt.
  perform remember_name(v_profile, x.name, x.product_id, true)
  from (select min(i.description) as name, (array_agg(i.product_id))[1] as product_id
        from purchase_items i where i.purchase_id = p_purchase_id
        group by name_key(i.description) having count(distinct i.product_id) = 1) x
  where not exists (select 1 from products p where p.shop_id = v_profile.shop_id and name_key(p.name) = name_key(x.name));
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function remember_name(profiles, text, uuid, boolean) from public, anon, authenticated;
revoke execute on function unmatched_names() from public, anon;
revoke execute on function match_name(text, uuid) from public, anon;
revoke execute on function keep_names_apart(text, uuid) from public, anon;
revoke execute on function merge_products(uuid, uuid) from public, anon;
grant execute on function unmatched_names() to authenticated;
grant execute on function match_name(text, uuid) to authenticated;
grant execute on function keep_names_apart(text, uuid) to authenticated;
grant execute on function merge_products(uuid, uuid) to authenticated;
