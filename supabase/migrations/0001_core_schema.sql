-- DLMI Spare Parts System: core schema
create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

create type public.app_role as enum ('technician','storekeeper','buyer','admin');
create type public.movement_type as enum ('take','return','receive','count_adjust','import');
create type public.movement_status as enum ('pending','complete');
create type public.task_status as enum ('alerted','registered_in_sap','ordered','received','cancelled');
create type public.sourcing_flag as enum ('oem_only','equivalent_ok','generic_ok');

-- ---------- People ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null,
  role public.app_role not null default 'technician',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Reference data ----------
create table public.machines (
  id serial primary key,
  name text unique not null,
  in_use boolean not null default true
);

create table public.stations (
  id serial primary key,
  machine_id int references public.machines(id) on delete cascade,
  name text not null,
  unique (machine_id, name)
);

create table public.suppliers (
  id serial primary key,
  name text unique not null,
  contact_name text,
  phone text,
  email text,
  lead_time_days int not null default 14,
  notes text
);

-- ---------- Parts ----------
create table public.parts (
  id bigserial primary key,
  code text not null,
  alt_codes text not null default '',
  description text,
  category text,
  brand text,
  standard text,
  size text,
  qty_on_hand int not null default 0,
  unit text not null default 'pcs',
  bin text,
  machine_id int references public.machines(id) on delete set null,
  station_id int references public.stations(id) on delete set null,
  image_path text,
  supplier_id int references public.suppliers(id) on delete set null,
  is_critical boolean not null default false,
  is_food_contact boolean not null default false,
  sourcing public.sourcing_flag not null default 'oem_only',
  threshold int not null default 1,
  restock_qty int not null default 1,
  reorder_point int,
  lead_time_days int,
  unit_price numeric(12,2),
  warranty_months int,
  shelf_life_months int,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stock_status text generated always as (
    case when qty_on_hand <= 0 then 'out'
         when qty_on_hand <= greatest(threshold, 1) then 'risk'
         else 'ok' end
  ) stored,
  search_text text generated always as (
    lower(code || ' ' || alt_codes || ' ' || coalesce(description, '') || ' ' || coalesce(bin, ''))
  ) stored
);
create index parts_search_trgm on public.parts using gin (search_text gin_trgm_ops);
create index parts_status_idx on public.parts (stock_status);
create index parts_machine_idx on public.parts (machine_id);

create table public.part_codes (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  code text not null,
  code_type text not null default 'other', -- tetrapak | maker | supplier | sap | other
  unique (part_id, code)
);
create index part_codes_code_idx on public.part_codes (lower(code));

-- keep parts.alt_codes in sync for search
create or replace function public.sync_alt_codes() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid bigint := coalesce(new.part_id, old.part_id);
begin
  update public.parts p
     set alt_codes = coalesce((select string_agg(code, ' ') from public.part_codes where part_id = pid), '')
   where p.id = pid;
  return null;
end $$;
create trigger part_codes_sync after insert or update or delete on public.part_codes
for each row execute function public.sync_alt_codes();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger parts_touch before update on public.parts
for each row execute function public.touch_updated_at();

-- ---------- Movements ----------
create table public.stock_movements (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  actor_name text, -- for imported LogBook rows without an app user
  type public.movement_type not null,
  qty int not null,            -- signed change to stock
  balance_after int not null,
  machine_id int references public.machines(id) on delete set null,
  station_id int references public.stations(id) on delete set null,
  reason text,
  note text,
  status public.movement_status not null default 'complete',
  source text not null default 'app', -- app | chat | import | simulated
  is_simulated boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index movements_part_idx on public.stock_movements (part_id, created_at desc);
create index movements_created_idx on public.stock_movements (created_at desc);
create index movements_pending_idx on public.stock_movements (user_id) where status = 'pending';

-- ---------- Restock workflow ----------
create table public.restock_tasks (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  status public.task_status not null default 'alerted',
  trigger_qty int not null,
  po_number text,
  notes text,
  created_at timestamptz not null default now(),
  registered_by uuid references public.profiles(id), registered_at timestamptz,
  ordered_by uuid references public.profiles(id), ordered_at timestamptz,
  received_by uuid references public.profiles(id), received_at timestamptz,
  received_qty int
);
create unique index restock_one_open_per_part on public.restock_tasks (part_id)
  where status in ('alerted','registered_in_sap','ordered');

create table public.notifications (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'info', -- out_of_stock | at_risk | task | reminder | info
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------- Data quality ----------
create table public.data_issues (
  id bigserial primary key,
  part_id bigint references public.parts(id) on delete cascade,
  source_sheet text,
  source_row int,
  field text,
  issue text not null,
  raw_value text,
  status text not null default 'open', -- open | resolved | ignored
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- Stock counts ----------
create table public.stock_counts (
  id bigserial primary key,
  bin text,
  counted_by uuid references public.profiles(id),
  status text not null default 'open', -- open | posted
  created_at timestamptz not null default now(),
  posted_at timestamptz
);
create table public.stock_count_lines (
  id bigserial primary key,
  count_id bigint not null references public.stock_counts(id) on delete cascade,
  part_id bigint not null references public.parts(id) on delete cascade,
  system_qty int not null,
  counted_qty int not null,
  variance int generated always as (counted_qty - system_qty) stored,
  unique (count_id, part_id)
);

-- =====================================================================
-- Helpers
-- =====================================================================
create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.has_role(roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(roles) from public.profiles where id = auth.uid() and active), false)
$$;

create or replace function public.notify_roles(roles public.app_role[], p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select id, p_kind, p_title, p_body, p_link from public.profiles where active and role = any(roles);
$$;

-- =====================================================================
-- record_movement: the ONLY way stock changes
-- =====================================================================
create or replace function public.record_movement(
  p_part_id bigint,
  p_type public.movement_type,
  p_qty int,
  p_machine_id int default null,
  p_station_id int default null,
  p_reason text default null,
  p_note text default null,
  p_pending boolean default false,
  p_source text default 'app'
) returns public.stock_movements
language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role := public.my_role();
  v_part public.parts;
  v_delta int;
  v_new int;
  v_mv public.stock_movements;
begin
  if v_role is null then raise exception 'Not signed in or account inactive'; end if;
  if p_type in ('receive','count_adjust') and v_role not in ('storekeeper','admin','buyer') then
    raise exception 'Only storekeepers, buyers or admins can receive or adjust stock';
  end if;
  if p_type = 'import' then raise exception 'Import movements are not allowed here'; end if;
  if p_type <> 'count_adjust' and (p_qty is null or p_qty <= 0) then
    raise exception 'Quantity must be greater than 0';
  end if;

  select * into v_part from public.parts where id = p_part_id for update;
  if not found then raise exception 'Part not found'; end if;

  v_delta := case p_type when 'take' then -p_qty else p_qty end;
  v_new := v_part.qty_on_hand + v_delta;
  if v_new < 0 then
    raise exception 'Only % in stock for %', v_part.qty_on_hand, v_part.code;
  end if;

  update public.parts set qty_on_hand = v_new where id = p_part_id;

  insert into public.stock_movements
    (part_id, user_id, type, qty, balance_after, machine_id, station_id, reason, note, status, source, completed_at)
  values
    (p_part_id, auth.uid(), p_type, v_delta, v_new,
     coalesce(p_machine_id, v_part.machine_id), coalesce(p_station_id, v_part.station_id),
     p_reason, p_note,
     case when p_pending then 'pending'::public.movement_status else 'complete' end,
     p_source,
     case when p_pending then null else now() end)
  returning * into v_mv;

  -- Alerts
  if v_new <= 0 and v_part.qty_on_hand > 0 then
    insert into public.restock_tasks (part_id, trigger_qty) values (p_part_id, v_new)
    on conflict do nothing;
    perform public.notify_roles(array['storekeeper']::public.app_role[], 'out_of_stock',
      'Out of stock: ' || v_part.code, 'Register ' || coalesce(v_part.description, v_part.code) || ' in SAP.', '/tasks');
    perform public.notify_roles(array['buyer']::public.app_role[], 'out_of_stock',
      'Reorder needed: ' || v_part.code, coalesce(v_part.description, v_part.code) || ' has run out.', '/tasks');
  elsif v_new > 0 and v_new <= greatest(v_part.threshold, 1) and v_part.qty_on_hand > greatest(v_part.threshold, 1) then
    perform public.notify_roles(array['buyer','admin']::public.app_role[], 'at_risk',
      'High risk: ' || v_part.code, 'Only ' || v_new || ' left of ' || coalesce(v_part.description, v_part.code) || '.', '/parts/' || p_part_id);
  end if;

  return v_mv;
end $$;

-- Finish a quick-grab later
create or replace function public.complete_movement(
  p_movement_id bigint, p_machine_id int, p_station_id int, p_reason text, p_note text default null
) returns public.stock_movements
language plpgsql security definer set search_path = public as $$
declare v_mv public.stock_movements;
begin
  update public.stock_movements
     set machine_id = p_machine_id, station_id = p_station_id, reason = p_reason,
         note = coalesce(p_note, note), status = 'complete', completed_at = now()
   where id = p_movement_id and status = 'pending'
     and (user_id = auth.uid() or public.has_role(array['admin']::public.app_role[]))
  returning * into v_mv;
  if not found then raise exception 'Pending log not found'; end if;
  return v_mv;
end $$;

-- Move a restock task along: alerted -> registered_in_sap -> ordered -> received
create or replace function public.advance_restock_task(
  p_task_id bigint, p_status public.task_status, p_po_number text default null, p_received_qty int default null
) returns public.restock_tasks
language plpgsql security definer set search_path = public as $$
declare v_role public.app_role := public.my_role(); v_task public.restock_tasks;
begin
  select * into v_task from public.restock_tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;

  if p_status = 'registered_in_sap' and v_role not in ('storekeeper','admin') then
    raise exception 'Only the storekeeper can mark a part registered in SAP';
  elsif p_status in ('ordered','cancelled') and v_role not in ('buyer','admin') then
    raise exception 'Only buyers can mark a part ordered or cancel';
  elsif p_status = 'received' and v_role not in ('storekeeper','buyer','admin') then
    raise exception 'Only storekeepers or buyers can receive stock';
  end if;

  update public.restock_tasks set
    status = p_status,
    po_number = coalesce(p_po_number, po_number),
    registered_by = case when p_status = 'registered_in_sap' then auth.uid() else registered_by end,
    registered_at = case when p_status = 'registered_in_sap' then now() else registered_at end,
    ordered_by = case when p_status = 'ordered' then auth.uid() else ordered_by end,
    ordered_at = case when p_status = 'ordered' then now() else ordered_at end,
    received_by = case when p_status = 'received' then auth.uid() else received_by end,
    received_at = case when p_status = 'received' then now() else received_at end,
    received_qty = case when p_status = 'received' then p_received_qty else received_qty end
  where id = p_task_id returning * into v_task;

  if p_status = 'received' then
    if coalesce(p_received_qty, 0) <= 0 then raise exception 'Enter the quantity received'; end if;
    perform public.record_movement(v_task.part_id, 'receive', p_received_qty, null, null,
      'Restock received' || coalesce(' (PO ' || v_task.po_number || ')', ''));
  end if;
  return v_task;
end $$;

-- Raise a restock request by hand (technician "needs restock" flag)
create or replace function public.flag_restock(p_part_id bigint, p_note text default null)
returns public.restock_tasks
language plpgsql security definer set search_path = public as $$
declare v_task public.restock_tasks; v_part public.parts;
begin
  if public.my_role() is null then raise exception 'Not signed in'; end if;
  select * into v_part from public.parts where id = p_part_id;
  insert into public.restock_tasks (part_id, trigger_qty, notes)
  values (p_part_id, v_part.qty_on_hand, p_note)
  on conflict do nothing returning * into v_task;
  if v_task.id is null then raise exception 'There is already an open restock task for this part'; end if;
  perform public.notify_roles(array['buyer','storekeeper']::public.app_role[], 'task',
    'Restock requested: ' || v_part.code, coalesce(p_note, 'Flagged by a technician.'), '/tasks');
  return v_task;
end $$;

-- Post a stock count: adjusts stock to what was counted
create or replace function public.post_stock_count(p_count_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can post a stock count';
  end if;
  for r in select l.*, p.qty_on_hand from public.stock_count_lines l join public.parts p on p.id = l.part_id
           where l.count_id = p_count_id loop
    if r.counted_qty <> r.qty_on_hand then
      perform public.record_movement(r.part_id, 'count_adjust', r.counted_qty - r.qty_on_hand,
        null, null, 'Stock count #' || p_count_id);
      n := n + 1;
    end if;
  end loop;
  update public.stock_counts set status = 'posted', posted_at = now() where id = p_count_id;
  return n;
end $$;

-- Admin: create a user who signs in with username + password
create or replace function public.admin_create_user(
  p_username text, p_full_name text, p_role public.app_role, p_password text
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(trim(p_username)) || '@dlmi.local';
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  if length(p_password) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('username', p_username),
    now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, username, full_name, role) values (v_id, lower(trim(p_username)), p_full_name, p_role);
  return v_id;
end $$;

create or replace function public.admin_set_password(p_user_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  if length(p_password) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_user_id;
end $$;

-- =====================================================================
-- Analytics views (security_invoker so RLS applies)
-- =====================================================================
create or replace view public.part_forecast with (security_invoker = true) as
with outs as (
  select part_id, created_at::date d, -qty q
  from public.stock_movements where type = 'take'
),
agg as (
  select part_id,
         count(*) events,
         sum(q) total_out,
         min(d) first_out,
         max(d) last_out,
         sum(q) filter (where d > current_date - 90) out_90d
  from outs group by part_id
)
select p.id part_id, p.code, p.description, p.qty_on_hand, p.stock_status, p.is_critical,
       p.machine_id, p.bin,
       coalesce(p.lead_time_days, s.lead_time_days, 14) lead_time_days,
       coalesce(a.events, 0) events,
       coalesce(a.total_out, 0) total_out,
       coalesce(a.out_90d, 0) out_90d,
       a.first_out, a.last_out,
       -- Croston / SBA: avg demand size / avg interval between demands, x 0.95 bias correction
       case when a.events >= 2 then
         round((a.total_out::numeric / a.events) /
               greatest((a.last_out - a.first_out)::numeric / (a.events - 1), 1) * 0.95, 4)
       when a.events = 1 then
         round(a.total_out::numeric / greatest(current_date - a.first_out, 30), 4)
       else 0 end daily_rate
from public.parts p
left join agg a on a.part_id = p.id
left join public.suppliers s on s.id = p.supplier_id
where p.active;

create or replace view public.part_risk with (security_invoker = true) as
select f.*,
  case when f.daily_rate > 0 then round(f.qty_on_hand / f.daily_rate) end days_of_cover,
  case when f.daily_rate > 0 then current_date + (f.qty_on_hand / f.daily_rate)::int end runout_date,
  ceil(f.daily_rate * f.lead_time_days * 1.5)::int suggested_reorder_point,
  case
    when f.qty_on_hand <= 0 then 'out'
    when f.daily_rate > 0 and f.qty_on_hand / f.daily_rate <= f.lead_time_days then 'high'
    when f.qty_on_hand <= 1 then 'high'
    when f.daily_rate > 0 and f.qty_on_hand / f.daily_rate <= f.lead_time_days * 2 then 'medium'
    else 'low' end risk_level
from public.part_forecast f;

create or replace view public.weekly_usage with (security_invoker = true) as
select date_trunc('week', created_at)::date week,
       sum(-qty) filter (where type = 'take') qty_out,
       sum(qty) filter (where type in ('receive','return')) qty_in,
       count(*) filter (where type = 'take') withdrawals
from public.stock_movements
group by 1 order by 1;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.machines enable row level security;
alter table public.stations enable row level security;
alter table public.suppliers enable row level security;
alter table public.parts enable row level security;
alter table public.part_codes enable row level security;
alter table public.stock_movements enable row level security;
alter table public.restock_tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.data_issues enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_count_lines enable row level security;

-- read access for any active user
create policy "read profiles" on public.profiles for select to authenticated using (public.my_role() is not null);
create policy "read machines" on public.machines for select to authenticated using (public.my_role() is not null);
create policy "read stations" on public.stations for select to authenticated using (public.my_role() is not null);
create policy "read suppliers" on public.suppliers for select to authenticated using (public.my_role() is not null);
create policy "read parts" on public.parts for select to authenticated using (public.my_role() is not null);
create policy "read part_codes" on public.part_codes for select to authenticated using (public.my_role() is not null);
create policy "read movements" on public.stock_movements for select to authenticated using (public.my_role() is not null);
create policy "read tasks" on public.restock_tasks for select to authenticated using (public.my_role() is not null);
create policy "read issues" on public.data_issues for select to authenticated using (public.my_role() is not null);
create policy "read counts" on public.stock_counts for select to authenticated using (public.my_role() is not null);
create policy "read count lines" on public.stock_count_lines for select to authenticated using (public.my_role() is not null);

-- own notifications
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- admin writes on master data (stock qty itself only changes via record_movement)
create policy "admin profiles" on public.profiles for update to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));
create policy "admin machines" on public.machines for all to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));
create policy "admin stations" on public.stations for all to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));
create policy "buyer/admin suppliers" on public.suppliers for all to authenticated
  using (public.has_role(array['admin','buyer']::public.app_role[])) with check (public.has_role(array['admin','buyer']::public.app_role[]));
create policy "admin parts insert" on public.parts for insert to authenticated
  with check (public.has_role(array['admin']::public.app_role[]));
create policy "admin/buyer parts update" on public.parts for update to authenticated
  using (public.has_role(array['admin','buyer']::public.app_role[])) with check (public.has_role(array['admin','buyer']::public.app_role[]));
create policy "admin part_codes" on public.part_codes for all to authenticated
  using (public.has_role(array['admin','buyer']::public.app_role[])) with check (public.has_role(array['admin','buyer']::public.app_role[]));
create policy "admin issues" on public.data_issues for update to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));
create policy "store counts insert" on public.stock_counts for insert to authenticated
  with check (public.has_role(array['storekeeper','admin']::public.app_role[]));
create policy "store count lines" on public.stock_count_lines for all to authenticated
  using (public.has_role(array['storekeeper','admin']::public.app_role[])) with check (public.has_role(array['storekeeper','admin']::public.app_role[]));

-- stop admins/buyers from editing qty directly: only record_movement may change it
create or replace function public.guard_qty() returns trigger
language plpgsql set search_path = public as $$
begin
  -- record_movement is SECURITY DEFINER, so inside it current_user is the owner, not 'authenticated'
  if new.qty_on_hand is distinct from old.qty_on_hand and current_user in ('authenticated', 'anon') then
    raise exception 'Stock quantity can only change through a stock movement';
  end if;
  return new;
end $$;
create trigger parts_guard_qty before update on public.parts
for each row execute function public.guard_qty();

-- function grants
revoke execute on function public.admin_create_user, public.admin_set_password from anon, public;
revoke execute on function public.record_movement, public.complete_movement, public.advance_restock_task,
  public.flag_restock, public.post_stock_count from anon, public;
grant execute on function public.record_movement, public.complete_movement, public.advance_restock_task,
  public.flag_restock, public.post_stock_count, public.admin_create_user, public.admin_set_password,
  public.my_role, public.has_role to authenticated;
revoke execute on function public.notify_roles from anon, authenticated, public;

-- Realtime
alter publication supabase_realtime add table public.parts, public.stock_movements, public.restock_tasks, public.notifications;
