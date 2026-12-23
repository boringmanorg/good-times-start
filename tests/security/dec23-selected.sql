\set ON_ERROR_STOP on
-- Run ONLY on a fresh disposable local database. No managed/production connection.
create extension if not exists pgcrypto;
create schema auth;
create role anon; create role authenticated; create role service_role;
create type public.restaurant_role as enum ('owner','manager','cashier','captain','kitchen');
create table public.plans(id text primary key, features jsonb not null default '[]');
create table public.accounts(id uuid primary key, plan_id text not null, status text not null default 'active');
create table public.restaurants(id uuid primary key, account_id uuid);
create table public.restaurant_members(restaurant_id uuid, user_id uuid, role public.restaurant_role);
create table public.restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean default false, primary key(restaurant_id,kind,record_id));
create table public.settle_approvals(id uuid primary key default gen_random_uuid(), restaurant_id uuid not null, user_id uuid not null, bill_key text, created_at timestamptz not null default now(), purpose text not null);
create table public.terminals(
  restaurant_id uuid not null, device_id text not null, series text not null default '', description text not null default '',
  app text not null default '', device_kind text not null default '', login_email text not null default '', user_id uuid,
  status text not null default 'active', first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  last_ip text, last_location text, network_seen_at timestamptz, approved_at timestamptz, approved_by uuid, approved_via text,
  claim_user_id uuid, claim_email text, claim_at timestamptz, primary key(restaurant_id,device_id));
create table public.guest_orders(id uuid primary key default gen_random_uuid(), restaurant_id uuid not null, status text not null default 'new', pay_state text not null default 'proof_sent', pay_proof text, paid_at timestamptz);
create table public.guest_reservations(id uuid primary key default gen_random_uuid(), restaurant_id uuid not null, guest_name text not null);
create table public.gift_cards(id uuid primary key default gen_random_uuid(), account_id uuid not null, code text not null, status text not null default 'active', expires_on date, balance numeric not null);
create table public.gift_card_events(card_id uuid, account_id uuid, restaurant_id uuid, kind text, amount numeric, bill_no text, by_user uuid);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
create function public.is_platform_admin() returns boolean language sql stable as $$ select false $$;
create function public.account_is_live(a uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from accounts where id=a and status='active') $$;
create function public.account_feature(a uuid,f text) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from accounts a join plans p on p.id=a.plan_id where a.id=a.id and a.id=$1 and p.features ? f) $$;
create function public.has_restaurant_role(r uuid,u uuid,rs public.restaurant_role[]) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from restaurant_members where restaurant_id=r and user_id=u and role=any(rs)) $$;
create function public.is_member(r uuid,u uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from restaurant_members where restaurant_id=r and user_id=u) $$;
create function public.admin_code_step(r uuid,c text) returns bigint language sql stable security definer as $$ select case when c='123456' then 1::bigint end $$;
create function public.use_staff_approval(_id text,_purpose text,_restaurant uuid,_user uuid,_bill text) returns boolean language plpgsql security definer set search_path=public as $$
declare appr uuid;
begin
  if coalesce(_id,'')='' then return false; end if;
  select a.id into appr from settle_approvals a where a.id::text=_id and a.purpose=_purpose and a.restaurant_id=_restaurant and a.user_id=_user
    and a.created_at>now()-interval '15 minutes' and (a.bill_key is null or a.bill_key=_bill) for update;
  if appr is null then return false; end if;
  update settle_approvals set bill_key=_bill where id=appr and bill_key is null;
  return true;
end $$;
create function public.verify_void_approval_code(uuid,text,text) returns boolean language sql as $$ select false $$;
create function public.get_void_approval_code() returns text language sql as $$ select '' $$;
create function public.setup_void_approval_code() returns void language sql as $$ select $$;

\ir ../../drizzle/migrations/0062_selected_security_fixes_dec23.sql

create trigger customer_guard before insert or update on public.restaurant_records for each row execute function public.guard_customer_points_adjustment();
alter table public.guest_orders enable row level security;
alter table public.guest_reservations enable row level security;
grant usage on schema public,auth to authenticated;
grant select,insert,update on public.restaurant_records,public.terminals,public.guest_orders to authenticated;
grant select on public.guest_reservations to authenticated;
grant execute on function public.approve_admin_action(uuid,text,text),public.approve_this_terminal(uuid,text,text,text),public.decide_terminal(uuid,text,text,boolean),public.redeem_gift_card(uuid,text,numeric,text),public.verify_guest_order_payment(uuid,uuid) to authenticated;

create function public.expect_refused(statement text) returns void language plpgsql as $$
declare ok boolean:=false;
begin
  begin execute statement; exception when check_violation or raise_exception or insufficient_privilege then ok:=true; end;
  if not ok then raise exception 'Expected refusal: %',statement; end if;
end $$;
create function public.expect(ok boolean,what text) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FAILED: %',what; end if; end $$;

\set R '''22222222-2222-2222-2222-222222222222'''
\set A '''11111111-1111-1111-1111-111111111111'''
\set O '''66666666-6666-6666-6666-666666666666'''
\set M '''77777777-7777-7777-7777-777777777777'''
\set C '''33333333-3333-3333-3333-333333333333'''
\set C2 '''44444444-4444-4444-4444-444444444444'''
insert into public.plans values ('pro','[]');
insert into public.accounts values (:A,'pro','active');
insert into public.restaurants values (:R,:A);
insert into public.restaurant_members values (:R,:O,'owner'),(:R,:M,'manager'),(:R,:C,'cashier'),(:R,:C2,'cashier');
insert into public.terminals(restaurant_id,device_id,user_id,status) values
  (:R,'manager-own',:M,'pending'),(:R,'owner-own',:O,'pending'),(:R,'cashier-other',:C2,'pending'),(:R,'cashier-own',:C,'pending');

-- Terminal self-approval: owner yes, manager no, manager for someone else yes, staff with code yes.
set role authenticated; select set_config('test.user',:M,false);
select public.expect_refused('select public.approve_this_terminal(''22222222-2222-2222-2222-222222222222'',''manager-own'',''Manager terminal'','''')');
select public.expect_refused('select public.decide_terminal(''22222222-2222-2222-2222-222222222222'',''manager-own'',''Manager terminal'',true)');
select public.expect_refused('update public.terminals set status=''active'' where restaurant_id=''22222222-2222-2222-2222-222222222222'' and device_id=''manager-own''');
select public.expect(public.decide_terminal('22222222-2222-2222-2222-222222222222','cashier-other','Other counter',true)='active','manager approves another terminal');
select set_config('test.user',:O,false);
select public.expect(public.approve_this_terminal('22222222-2222-2222-2222-222222222222','owner-own','Owner terminal','')='active','owner approves own terminal');
select set_config('test.user',:C,false);
select public.expect(public.approve_this_terminal('22222222-2222-2222-2222-222222222222','cashier-own','Cashier terminal','123456')='active','staff admin-code approval');
reset role;

-- Manager standing discounts are stripped wherever the guest phone points; owner changes still work.
set role authenticated; select set_config('test.user',:M,false);
insert into public.restaurant_records values (:R,'customer','9999999999','{"discountPct":100,"priority":true}');
select public.expect((select payload->>'discountPct' is null from public.restaurant_records where restaurant_id=:R and kind='customer' and record_id='9999999999'),'manager discount stripped');
select public.expect((select payload->>'priority'='true' from public.restaurant_records where restaurant_id=:R and kind='customer' and record_id='9999999999'),'manager priority preserved');
select set_config('test.user',:O,false);
update public.restaurant_records set payload=payload||'{"discountPct":100}' where restaurant_id=:R and kind='customer' and record_id='9999999999';
select set_config('test.user',:M,false);
update public.restaurant_records set payload=payload||'{"discountPct":0}' where restaurant_id=:R and kind='customer' and record_id='9999999999';
select public.expect((select payload->>'discountPct'='100' from public.restaurant_records where restaurant_id=:R and kind='customer' and record_id='9999999999'),'manager cannot remove owner discount');
reset role;

-- Off-plan guest rows cannot be read or updated; enabling the feature restores staff access.
insert into public.guest_orders(id,restaurant_id,pay_proof) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',:R,'proof/one.png'),('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',:R,'proof/two.png');
insert into public.guest_reservations(restaurant_id,guest_name) values (:R,'Guest');
set role authenticated; select set_config('test.user',:C,false);
select public.expect((select count(*)=0 from public.guest_orders where restaurant_id=:R),'off-plan guest read denied');
select public.expect((select count(*)=0 from public.guest_reservations where restaurant_id=:R),'off-plan booking read denied');
select public.expect_refused('select public.verify_guest_order_payment(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'',null)');
reset role;
update public.plans set features='["qr_ordering","bookings","gift_cards"]';
set role authenticated; select set_config('test.user',:C,false);
select public.expect((select count(*)=2 from public.guest_orders where restaurant_id=:R),'on-plan guest read');
select public.expect((select count(*)=1 from public.guest_reservations where restaurant_id=:R),'on-plan booking read');
select public.expect_refused('select public.verify_guest_order_payment(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'',null)');
select public.approve_admin_action(:R,'123456','guest_payment') as approval \gset
select public.expect(public.verify_guest_order_payment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',:'approval')='paid','approved cashier verification');
select public.expect_refused('select public.verify_guest_order_payment(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'','''||:'approval'||''')');
select set_config('test.user',:O,false);
select public.expect(public.verify_guest_order_payment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',null)='paid','owner direct verification');
reset role;

-- Gift-card redemption follows the plan and live status.
insert into public.gift_cards(account_id,code,balance) values (:A,'CARD1',100);
update public.accounts set status='expired';
set role authenticated; select set_config('test.user',:C,false);
select public.expect((select count(*)=0 from public.guest_orders where restaurant_id=:R),'expired guest read denied');
select public.expect_refused('select public.redeem_gift_card(''22222222-2222-2222-2222-222222222222'',''CARD1'',10,null)');
reset role;
update public.accounts set status='active';
set role authenticated; select set_config('test.user',:C,false);
select public.expect((select public.redeem_gift_card(:R,'CARD1',10,null)).balance=90,'live plan gift redemption');
select public.expect(not has_function_privilege('authenticated','public.verify_void_approval_code(uuid,text,text)','execute'),'void code not callable');
select public.expect(not has_function_privilege('authenticated','public.get_void_approval_code()','execute'),'void code read not callable');
select public.expect(not has_function_privilege('authenticated','public.setup_void_approval_code()','execute'),'void code setup not callable');
reset role;

select 'Selected December 23 SQL rules passed; no production writes.' as result;
