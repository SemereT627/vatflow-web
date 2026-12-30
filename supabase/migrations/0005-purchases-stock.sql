-- Run manually in the Supabase SQL editor after 0004-tass-declarations, right before
-- deploying the code that uses it: purchases can then only be saved through the
-- functions below, so the older Purchases page stops saving.

begin;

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

commit;
