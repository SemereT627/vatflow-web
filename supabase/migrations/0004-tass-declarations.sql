-- Files for the Ministry of Revenues TASS site: sales with a buyer TIN, and
-- the shop's own purchases.
--
-- shops.mrc_number: the shop's sales machine, used when a sale has none of its
-- own. shops.commodity_code: TASS commodity type (98 = Construction Materials).
-- purchases: one row per supplier receipt, admins only, two-step session needed.
--
-- Run manually in the Supabase SQL editor BEFORE deploying the web code:
-- Shop settings and the nightly backup use these columns and this table.

begin;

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

commit;
