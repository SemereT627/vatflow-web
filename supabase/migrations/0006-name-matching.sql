-- Run manually in the Supabase SQL editor after 0005, before deploying the code that uses it.

begin;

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

commit;
