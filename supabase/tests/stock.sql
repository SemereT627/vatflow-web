-- Checks for purchases, stock and name matching (migrations 0005 and 0006). Everything is rolled back.
-- Run on a TEST database that has the schema, never the live one:
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/stock.sql
begin;

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
create function pg_temp.eq(p_what text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAILED %: got %, want %', p_what, p_got, p_want; end if;
end $$;
create function pg_temp.fails(p_what text, p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike p_like then raise exception 'FAILED %: wrong error "%"', p_what, sqlerrm; end if;
    return;
  end;
  raise exception 'FAILED %: expected an error', p_what;
end $$;
-- Fixed ids: ...01 shop A, 02 shop B, 0a admin A, 0b admin B, 0c seller A, b1 glue, b2 tape, b3 shop B's product.
create function pg_temp.id(p text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000000' || p)::uuid $$;
create function pg_temp.kg() returns uuid language sql as $$ select id from units where short_code = 'KG' and shop_id is null $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Africa/Addis_Ababa')::date $$;
create function pg_temp.sell(p_no text, p_product text, p_qty numeric, p_client text default null, p_date date default null)
returns uuid language sql as $$
  select create_sale(p_client, 'G', 1::smallint, null, null, coalesce(p_date, pg_temp.today()), null, p_no,
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'description', 'x',
      'unit_of_measure', pg_temp.kg(), 'quantity', p_qty, 'unit_price', 10)));
$$;
create function pg_temp.buy(p_no text, p_product text, p_qty numeric) returns uuid language sql as $$
  select save_purchase(null, '0012345678', 'ABC Trading', p_no, pg_temp.today() - 5, null, false, null, null,
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'description', 'Adesive', 'quantity', p_qty, 'unit_cost', 7)));
$$;
create function pg_temp.status(p uuid) returns text language sql as $$ select review_status from sales where id = p $$;
create function pg_temp.figures(p text) returns text language sql as $$
  select concat_ws('/', trim_scale(bought), trim_scale(adjusted), trim_scale(sold), trim_scale(waiting), trim_scale(left_quantity), trim_scale(available))
  from product_stock() where product_id = pg_temp.id(p) $$;

insert into auth.users (id) values (pg_temp.id('0a')), (pg_temp.id('0b')), (pg_temp.id('0c'));
insert into shops (id, owner_name, business_name) values (pg_temp.id('01'), 'A', 'A'), (pg_temp.id('02'), 'B', 'B');
insert into profiles (id, shop_id, full_name, role) values
  (pg_temp.id('0a'), pg_temp.id('01'), 'Admin A', 'admin'),
  (pg_temp.id('0b'), pg_temp.id('02'), 'Admin B', 'admin'),
  (pg_temp.id('0c'), pg_temp.id('01'), 'Seller A', 'seller');
insert into products (id, shop_id, name, unit_price_before_vat, unit_of_measure) values
  (pg_temp.id('b1'), pg_temp.id('01'), 'Glue', 10, pg_temp.kg()),
  (pg_temp.id('b2'), pg_temp.id('01'), 'Tape', 10, pg_temp.kg()),
  (pg_temp.id('b3'), pg_temp.id('02'), 'Other', 10, pg_temp.kg());

do $$
declare
  buy1 uuid; buy2 uuid; web1 uuid; web2 uuid; phone1 uuid; old1 uuid; free1 uuid;
begin
  perform pg_temp.sign_in(pg_temp.id('0c'));
  perform pg_temp.eq('untracked sells freely', pg_temp.status(pg_temp.sell('F1', 'b1', 999)), 'approved');
  perform pg_temp.fails('seller cannot buy', $q$select pg_temp.buy('P0', 'b1', 1)$q$, '%Only admins%');
  perform pg_temp.fails('seller cannot adjust', $q$select adjust_stock(pg_temp.id('b1'), 1, 'x')$q$, '%Only admins%');

  perform pg_temp.sign_in(pg_temp.id('0a'));
  update sales set voided_at = now() where vat_receipt_number = 'F1';
  buy1 := pg_temp.buy('P1', 'b1', 100);
  perform pg_temp.eq('pending purchase adds nothing', pg_temp.figures('b1'), null::text);
  perform approve_purchase(buy1);
  perform pg_temp.eq('approved purchase', pg_temp.figures('b1'), '100/0/0/0/100/100');
  perform pg_temp.fails('approve twice', format('select approve_purchase(%L)', buy1), '%any more%');
  perform pg_temp.fails('same receipt twice', $q$select pg_temp.buy('P1', 'b1', 5)$q$, '%already recorded%');
  perform pg_temp.fails('another shop''s product', $q$select pg_temp.buy('P9', 'b3', 5)$q$, '%Unknown product%');
  perform pg_temp.fails('zero quantity', $q$select pg_temp.buy('P9', 'b1', 0)$q$, '%greater than 0%');
  perform pg_temp.fails('NaN quantity', $q$select pg_temp.buy('P9', 'b1', 'NaN')$q$, '%greater than 0%');

  perform pg_temp.sign_in(pg_temp.id('0c'));
  web1 := pg_temp.sell('W1', 'b1', 60);
  perform pg_temp.eq('web sale in stock', pg_temp.status(web1), 'approved');
  phone1 := pg_temp.sell('M1', 'b1', 30, 'client-1');
  perform pg_temp.eq('phone sale waits', pg_temp.figures('b1'), '100/0/60/30/40/10');
  web2 := pg_temp.sell('W2', 'b1', 20);
  perform pg_temp.eq('short web sale is flagged', pg_temp.status(web2), 'pending');
  old1 := pg_temp.sell('W0', 'b1', 500, null, pg_temp.today() - 1);
  perform pg_temp.eq('seller''s late receipt waits', pg_temp.status(old1), 'pending');
  perform pg_temp.eq('old sale not counted', pg_temp.figures('b1'), '100/0/60/50/40/-10');

  perform pg_temp.sign_in(pg_temp.id('0a'));
  update sales set review_status = 'approved' where id = old1;
  perform pg_temp.eq('late receipt approved, not counted', pg_temp.figures('b1'), '100/0/60/50/40/-10');
  perform pg_temp.eq('admin''s late receipt needs no approval', pg_temp.status(pg_temp.sell('W00', 'b1', 1, null, pg_temp.today() - 1)), 'approved');
  update sales set review_status = 'approved' where id = phone1;
  perform pg_temp.eq('phone sale approved', pg_temp.figures('b1'), '100/0/90/20/10/-10');
  perform pg_temp.fails('approve short sale', format('update sales set review_status = ''approved'' where id = %L', web2), '%Glue: 20 needed, 10 available%');
  perform adjust_stock(pg_temp.id('b1'), 10, 'Found on shelf');
  update sales set review_status = 'approved' where id = web2;
  perform pg_temp.eq('approved after correction', pg_temp.figures('b1'), '100/10/110/0/0/0');

  update sales set voided_at = now() where id = web1;
  perform pg_temp.eq('void returns stock', pg_temp.figures('b1'), '100/10/50/0/60/60');
  update sales set voided_at = null where id = web1;
  perform pg_temp.eq('restore in stock', pg_temp.status(web1), 'approved');
  update sales set voided_at = now() where id = web1;
  perform adjust_stock(pg_temp.id('b1'), -5, 'Damaged');
  update sales set voided_at = null where id = web1;
  perform pg_temp.eq('restore short is flagged', pg_temp.status(web1), 'pending');

  perform pg_temp.fails('unit locked', $q$update products set unit_of_measure = (select id from units where short_code = 'GM') where id = pg_temp.id('b1')$q$, '%unit can''t be changed%');
  perform pg_temp.fails('reject needs reason', format('select reject_purchase(%L, '' '')', buy1), '%reason%');
  perform reject_purchase(buy1, 'Wrong receipt');
  perform pg_temp.eq('rejecting removes stock', pg_temp.figures('b1'), '0/5/50/60/-45/-105');
  perform pg_temp.eq('rejected receipt can be re-entered', pg_temp.buy('P1', 'b1', 100) is not null, true);

  perform pg_temp.fails('negative first correction', $q$select adjust_stock(pg_temp.id('b2'), -1, 'x')$q$, '%no stock yet%');
  buy2 := pg_temp.buy('P2', 'b2', 5);
  perform approve_purchase(buy2);
  perform reject_purchase(buy2, 'Wrong');
  perform pg_temp.eq('untracked again', pg_temp.figures('b2'), null::text);

  perform pg_temp.sign_in(pg_temp.id('0b'));
  perform pg_temp.eq('other shop sees no stock', (select count(*) from product_stock()), 0::bigint);
  perform pg_temp.fails('other shop cannot reject', format('select reject_purchase(%L, ''x'')', buy2), '%not found%');
  perform pg_temp.fails('other shop cannot adjust', $q$select adjust_stock(pg_temp.id('b1'), 1, 'x')$q$, '%Unknown product%');
end $$;

-- Receipts without items (VAT records), amounts, editing and deleting.
create function pg_temp.save(p_id uuid, p_no text, p_vat_in boolean, p_amount numeric, p_vat numeric, p_items jsonb) returns uuid language sql as $$
  select save_purchase(p_id, '0012345678', 'ABC', p_no, pg_temp.today(), 'abc0012345', p_vat_in, p_amount, p_vat, p_items) $$;
create function pg_temp.sums(p uuid) returns text language sql as $$
  select concat_ws('/', status, trim_scale(amount_before_vat), trim_scale(vat)) from purchases where id = p $$;
do $$
declare
  plain uuid; withitems uuid;
  one jsonb := jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('b2'), 'description', 'Tape', 'quantity', 10, 'unit_cost', 115));
begin
  perform pg_temp.sign_in(pg_temp.id('0a'));
  perform pg_temp.fails('no amount and no items', 'select pg_temp.save(null, ''V1'', false, null, null, ''[]'')', '%greater than zero%');
  perform pg_temp.fails('TIN is required', $q$select save_purchase(null, null, 'x', 'V1', pg_temp.today(), null, false, 5, null, '[]')$q$, '%10 digits%');
  plain := pg_temp.save(null, 'v1', false, 1000, null, '[]');
  perform pg_temp.eq('VAT record needs no approval', pg_temp.sums(plain), 'approved/1000/150');
  perform pg_temp.save(plain, 'V1', false, 2000, 0, '[]');
  perform pg_temp.eq('VAT record can be edited', pg_temp.sums(plain), 'approved/2000/0');
  perform pg_temp.fails('VAT record twice', 'select pg_temp.save(null, ''V1'', false, 5, null, ''[]'')', '%already recorded%');

  withitems := pg_temp.save(null, 'V2', true, null, null, one);
  perform pg_temp.eq('amounts from items including VAT', pg_temp.sums(withitems), 'pending/1000/150');
  perform pg_temp.save(withitems, 'V2', false, null, null, one);
  perform pg_temp.eq('amounts from items before VAT', pg_temp.sums(withitems), 'pending/1150/172.5');
  perform pg_temp.eq('editing replaces the items', (select count(*) from purchase_items where purchase_id = withitems), 1::bigint);
  perform approve_purchase(withitems);
  perform pg_temp.fails('approved stock is locked', format('select pg_temp.save(%L, ''V2'', false, 1, null, ''[]'')', withitems), '%can''t be edited%');
  perform pg_temp.fails('approved stock is not deleted', format('select delete_purchase(%L)', withitems), '%Reject it first%');
  perform reject_purchase(withitems, 'Test');
  perform delete_purchase(withitems);
  perform pg_temp.save(plain, 'V1', false, null, null, one);
  perform pg_temp.eq('adding items asks for approval', pg_temp.sums(plain), 'pending/1150/172.5');
  perform pg_temp.sign_in(pg_temp.id('0b'));
  perform pg_temp.fails('other shop cannot delete', format('select delete_purchase(%L)', plain), '%not found%');
  perform pg_temp.fails('other shop cannot edit', format('select pg_temp.save(%L, ''V1'', false, 1, null, ''[]'')', plain), '%not found%');
  perform pg_temp.sign_in(pg_temp.id('0a'));
  perform delete_purchase(plain);
end $$;

-- Row level security, as the API's own role.
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}', true);
  if (select count(*) from purchases) <> 3 or (select count(*) from purchase_items) <> 3 then raise exception 'FAILED admin reads purchases'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal1"}', true);
  if (select count(*) from purchases) + (select count(*) from product_stock()) <> 0 then raise exception 'FAILED admin without two-step'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated","aal":"aal2"}', true);
  if (select count(*) from purchases) + (select count(*) from purchase_items) + (select count(*) from stock_adjustments) <> 0 then raise exception 'FAILED other shop reads'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated","aal":"aal1"}', true);
  if (select count(*) from purchases) + (select count(*) from purchase_items) + (select count(*) from stock_adjustments) <> 0 then raise exception 'FAILED seller reads costs'; end if;
  if (select count(*) from product_stock()) <> 1 then raise exception 'FAILED seller reads stock'; end if;
  begin
    perform stock_shortage(gen_random_uuid(), current_date, true);
    raise exception 'FAILED internal function is callable';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into stock_adjustments (shop_id, product_id, quantity, reason, created_by)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000b1', 1, 'x', '00000000-0000-4000-8000-00000000000c');
    raise exception 'FAILED direct insert allowed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}', true);
  begin
    update purchases set status = 'approved';
    raise exception 'FAILED approval can be skipped';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Name matching (migration 0006). More products of shop A: b4 cement, b5 its misspelled twin, b6 the same name in grams.
insert into products (id, shop_id, name, unit_price_before_vat, unit_of_measure) values
  (pg_temp.id('b4'), pg_temp.id('01'), 'Cement', 10, pg_temp.kg()),
  (pg_temp.id('b5'), pg_temp.id('01'), 'Cemant', 10, pg_temp.kg()),
  (pg_temp.id('b6'), pg_temp.id('01'), 'Cement powder', 10, (select id from units where short_code = 'GM' and shop_id is null));

create function pg_temp.line(p_no text, p_name text, p_product uuid default null) returns uuid language sql as $$
  select create_sale(null, 'G', 1::smallint, null, null, pg_temp.today(), null, p_no,
    jsonb_build_array(jsonb_build_object('product_id', p_product, 'description', p_name,
      'unit_of_measure', pg_temp.kg(), 'quantity', 1, 'unit_price', 10)));
$$;
create function pg_temp.linked(p_sale uuid) returns uuid language sql as $$ select product_id from sale_items where sale_id = p_sale $$;
create function pg_temp.names() returns text language sql as $$
  select string_agg(name || ':' || on_purchases || '/' || on_sales, ',' order by name collate "C") from unmatched_names() $$;

do $$
declare
  buy uuid; s1 uuid; s2 uuid;
begin
  perform pg_temp.sign_in(pg_temp.id('0a'));
  s1 := pg_temp.line('N1', 'Simento');
  perform pg_temp.eq('exact name is linked by itself', pg_temp.linked(pg_temp.line('N2', ' cement ')), pg_temp.id('b4'));
  buy := save_purchase(null, '0012345678', 'ABC', 'N-P1', pg_temp.today(), null, false, null, null,
    '[{"description": "SIMENTO", "quantity": 50, "unit_cost": 7}, {"description": "Sement", "quantity": 1, "unit_cost": 7}]');
  perform pg_temp.fails('approve unmatched', format('select approve_purchase(%L)', buy), '%Match every item%');
  perform pg_temp.eq('waiting names', pg_temp.names(), 'SIMENTO:1/0,Sement:1/0,Simento:0/1');

  perform match_name('simento', pg_temp.id('b4'));
  perform pg_temp.eq('match links the sale', pg_temp.linked(s1), pg_temp.id('b4'));
  perform pg_temp.eq('match links the purchase', pg_temp.names(), 'Sement:1/0');
  perform pg_temp.eq('match is remembered', pg_temp.linked(pg_temp.line('N3', 'SiMeNto')), pg_temp.id('b4'));
  perform keep_names_apart('Sement', pg_temp.id('b1'));
  perform pg_temp.eq('different item stays listed', pg_temp.names(), 'Sement:1/0');
  perform match_name('Sement', pg_temp.id('b4'));
  perform match_name('Sement', pg_temp.id('b5'));
  perform pg_temp.eq('one product per name', (select count(*) from name_decisions where name = 'Sement' and is_same), 1::bigint);
  perform match_name('Sement', pg_temp.id('b4'));
  perform approve_purchase(buy);
  perform pg_temp.eq('stock after matching', pg_temp.figures('b4'), '51/0/3/0/48/48');

  s2 := pg_temp.line('N4', 'Delivery');
  perform pg_temp.eq('free-text sale is listed', pg_temp.names(), 'Delivery:0/1');
  perform keep_names_apart('delivery', null);
  perform pg_temp.eq('not a stock item', pg_temp.names(), null::text);

  -- Approving remembers the supplier's spelling, but not one that is a product's own name.
  buy := save_purchase(null, '0012345678', 'ABC', 'N-P2', pg_temp.today(), null, false, null, null, jsonb_build_array(
    jsonb_build_object('product_id', pg_temp.id('b5'), 'description', 'CMNT', 'quantity', 5, 'unit_cost', 1),
    jsonb_build_object('product_id', pg_temp.id('b5'), 'description', 'Tape', 'quantity', 5, 'unit_cost', 1)));
  perform approve_purchase(buy);
  perform pg_temp.eq('spelling remembered', pg_temp.linked(pg_temp.line('N5', 'cmnt')), pg_temp.id('b5'));
  perform pg_temp.eq('product name not taken over', pg_temp.linked(pg_temp.line('N6', 'Tape')), pg_temp.id('b2'));

  perform pg_temp.fails('merge different units', 'select merge_products(pg_temp.id(''b4''), pg_temp.id(''b6''))', '%different units%');
  perform pg_temp.fails('merge with itself', 'select merge_products(pg_temp.id(''b4''), pg_temp.id(''b4''))', '%two different%');
  perform pg_temp.fails('merge another shop''s product', 'select merge_products(pg_temp.id(''b4''), pg_temp.id(''b3''))', '%Unknown product%');
  perform merge_products(pg_temp.id('b4'), pg_temp.id('b5'));
  perform pg_temp.eq('merge adds stock together', pg_temp.figures('b4'), '61/0/4/0/57/57');
  perform pg_temp.eq('merged product untracked', pg_temp.figures('b5'), null::text);
  perform pg_temp.eq('old product id is redirected', pg_temp.linked(pg_temp.line('N7', 'x', pg_temp.id('b5'))), pg_temp.id('b4'));
  perform pg_temp.eq('old name is redirected', pg_temp.linked(pg_temp.line('N8', 'Cemant')), pg_temp.id('b4'));
  perform pg_temp.eq('old spelling is redirected', pg_temp.linked(pg_temp.line('N9', 'CMNT')), pg_temp.id('b4'));
  s2 := pg_temp.line('N10', 'Cemant');
  perform pg_temp.eq('receipt keeps its printed name', (select description from sale_items where sale_id = s2), 'Cemant');
  perform pg_temp.fails('reactivate merged', 'update products set is_active = true where id = pg_temp.id(''b5'')', '%products_merged_inactive%');
  perform pg_temp.fails('merge into another shop', 'update products set merged_into = pg_temp.id(''b3'') where id = pg_temp.id(''b5'')', '%products_merged_into_fkey%');
  perform pg_temp.fails('line with another shop''s product', format('insert into sale_items (sale_id, product_id, description, unit_of_measure, quantity, unit_price, total_value, vat, value_after_vat) values (%L, pg_temp.id(''b3''), ''x'', pg_temp.kg(), 1, 1, 1, 0, 1)', s2), '%Unknown product%');
  s1 := create_sale(null, 'G', 1::smallint, null, null, pg_temp.today(), null, 'U1',
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('b4'), 'description', 'x',
      'unit_of_measure', (select id from units where short_code = 'GM' and shop_id is null), 'quantity', 1, 'unit_price', 1)));
  perform pg_temp.eq('sale in another unit is held', pg_temp.status(s1), 'pending');
  perform pg_temp.fails('and can''t be approved', format('update sales set review_status = ''approved'' where id = %L', s1), '%different unit%');
  perform pg_temp.fails('merge twice', 'select merge_products(pg_temp.id(''b4''), pg_temp.id(''b5''))', '%Unknown product%');

  perform pg_temp.sign_in(pg_temp.id('0c'));
  perform pg_temp.fails('seller cannot match', 'select match_name(''x'', pg_temp.id(''b4''))', '%Only admins%');
  perform pg_temp.fails('seller cannot merge', 'select merge_products(pg_temp.id(''b4''), pg_temp.id(''b1''))', '%Only admins%');
  perform pg_temp.sign_in(pg_temp.id('0b'));
  perform pg_temp.fails('other shop cannot match', 'select match_name(''x'', pg_temp.id(''b4''))', '%Unknown product%');
  perform pg_temp.eq('other shop sees no names', pg_temp.names(), null::text);
end $$;

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}', true);
  if (select count(*) from name_decisions) = 0 then raise exception 'FAILED admin reads names'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated","aal":"aal2"}', true);
  if (select count(*) from name_decisions) <> 0 then raise exception 'FAILED other shop reads names'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated","aal":"aal1"}', true);
  if (select count(*) from name_decisions) <> 0 then raise exception 'FAILED seller reads names'; end if;
  begin
    perform remember_name(null, 'x', null, false);
    raise exception 'FAILED internal function is callable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'stock checks passed' as result;
rollback;
