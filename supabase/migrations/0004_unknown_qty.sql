-- Parts whose quantity was blank in the Excel are "unknown", not "out of stock".
-- They show grey until a stock count (or receipt) confirms a real number.
drop view if exists public.part_risk, public.part_forecast, public.dashboard_kpis,
  public.stock_by_machine, public.usage_by_category;

alter table public.parts add column if not exists qty_unknown boolean not null default false;
alter table public.parts drop column stock_status;
alter table public.parts add column stock_status text generated always as (
  case when qty_unknown then 'unknown'
       when qty_on_hand <= 0 then 'out'
       when qty_on_hand <= greatest(threshold, 1) then 'risk'
       else 'ok' end
) stored;
create index if not exists parts_status_idx on public.parts (stock_status);

-- mark the blank-quantity rows from the import
update public.parts set qty_unknown = true
where qty_on_hand = 0
  and id in (select part_id from public.data_issues where field = 'QUANTITY' and issue = 'blank quantity');

-- record_movement: block takes on unknown qty; receipts and counts confirm the number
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
  if v_part.qty_unknown and p_type = 'take' then
    raise exception 'The quantity of % is unknown. Ask the storekeeper to count it first.', v_part.code;
  end if;

  v_delta := case p_type when 'take' then -p_qty else p_qty end;
  v_new := v_part.qty_on_hand + v_delta;
  if v_new < 0 then
    raise exception 'Only % in stock for %', v_part.qty_on_hand, v_part.code;
  end if;

  update public.parts set qty_on_hand = v_new,
         qty_unknown = case when p_type in ('receive','count_adjust') then false else qty_unknown end
   where id = p_part_id;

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

-- post_stock_count: a count also confirms parts whose qty was unknown, even if counted = 0
create or replace function public.post_stock_count(p_count_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can post a stock count';
  end if;
  for r in select l.*, p.qty_on_hand, p.qty_unknown from public.stock_count_lines l join public.parts p on p.id = l.part_id
           where l.count_id = p_count_id loop
    if r.counted_qty <> r.qty_on_hand then
      perform public.record_movement(r.part_id, 'count_adjust', r.counted_qty - r.qty_on_hand,
        null, null, 'Stock count #' || p_count_id);
      n := n + 1;
    elsif r.qty_unknown then
      update public.parts set qty_unknown = false where id = r.part_id;
    end if;
  end loop;
  update public.stock_counts set status = 'posted', posted_at = now() where id = p_count_id;
  return n;
end $$;

-- admin_import: carry the unknown flag
create or replace function public.admin_import(payload jsonb, p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_parts int; n_moves int; n_issues int;
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;

  if p_replace then
    truncate public.stock_movements, public.data_issues, public.part_codes, public.restock_tasks,
      public.stock_count_lines, public.stock_counts, public.notifications, public.parts, public.stations, public.machines
      restart identity cascade;
  end if;

  insert into public.machines (name)
  select distinct value #>> '{}' from jsonb_array_elements(payload->'machines')
  on conflict (name) do nothing;

  insert into public.stations (machine_id, name)
  select m.id, s->>'name'
  from jsonb_array_elements(payload->'stations') s
  left join public.machines m on m.name = s->>'machine'
  on conflict do nothing;

  insert into public.parts (code, description, category, brand, standard, size, qty_on_hand, qty_unknown, unit, bin,
                            machine_id, station_id, is_food_contact)
  select p->>'code', p->>'description', p->>'category', p->>'brand', p->>'standard', p->>'size',
         (p->>'qty')::int, coalesce((p->>'qty_unknown')::boolean, false), coalesce(p->>'unit', 'pcs'), p->>'bin',
         m.id,
         (select st.id from public.stations st
           where st.name = p->>'station' and st.machine_id is not distinct from m.id limit 1),
         coalesce((p->>'food')::boolean, false)
  from jsonb_array_elements(payload->'parts') p
  left join public.machines m on m.name = p->>'machine';
  get diagnostics n_parts = row_count;

  insert into public.part_codes (part_id, code, code_type)
  select pt.id, c->>'code', c->>'type'
  from jsonb_array_elements(payload->'parts') p
  cross join lateral jsonb_array_elements(p->'codes') c
  join public.parts pt on pt.code = p->>'code'
  on conflict do nothing;

  insert into public.stock_movements (part_id, actor_name, type, qty, balance_after, machine_id, station_id,
                                      reason, note, status, source, created_at, completed_at)
  select pt.id, mv->>'actor', (mv->>'type')::public.movement_type, (mv->>'qty')::int, (mv->>'balance')::int,
         pt.machine_id, pt.station_id, 'LogBook', mv->>'note', 'complete', 'import',
         (mv->>'at')::timestamptz, (mv->>'at')::timestamptz
  from jsonb_array_elements(payload->'movements') mv
  join public.parts pt on pt.code = mv->>'code';
  get diagnostics n_moves = row_count;

  insert into public.data_issues (part_id, source_sheet, source_row, field, issue, raw_value)
  select (select id from public.parts where code = i->>'code' limit 1),
         i->>'sheet', (i->>'row')::int, i->>'field', i->>'issue', i->>'raw'
  from jsonb_array_elements(payload->'issues') i;
  get diagnostics n_issues = row_count;

  return jsonb_build_object('parts', n_parts, 'movements', n_moves, 'issues', n_issues);
end $$;

-- recreate views
create view public.part_forecast with (security_invoker = true) as
with outs as (
  select part_id, created_at::date d, -qty q
  from public.stock_movements where type = 'take'
),
agg as (
  select part_id, count(*) events, sum(q) total_out, min(d) first_out, max(d) last_out,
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

create view public.part_risk with (security_invoker = true) as
select f.*,
  case when f.daily_rate > 0 then round(f.qty_on_hand / f.daily_rate) end days_of_cover,
  case when f.daily_rate > 0 then current_date + (f.qty_on_hand / f.daily_rate)::int end runout_date,
  ceil(f.daily_rate * f.lead_time_days * 1.5)::int suggested_reorder_point,
  case
    when f.stock_status = 'unknown' then 'unknown'
    when f.qty_on_hand <= 0 then 'out'
    when f.daily_rate > 0 and f.qty_on_hand / f.daily_rate <= f.lead_time_days then 'high'
    when f.qty_on_hand <= 1 then 'high'
    when f.daily_rate > 0 and f.qty_on_hand / f.daily_rate <= f.lead_time_days * 2 then 'medium'
    else 'low' end risk_level
from public.part_forecast f;

create view public.dashboard_kpis with (security_invoker = true) as
select
  (select count(*) from public.parts where active)::int total_parts,
  (select count(*) from public.parts where active and stock_status = 'out')::int out_of_stock,
  (select count(*) from public.parts where active and stock_status = 'risk')::int at_risk,
  (select count(*) from public.parts where active and stock_status = 'ok')::int in_stock,
  (select count(*) from public.parts where active and stock_status = 'unknown')::int qty_unknown,
  (select coalesce(sum(qty_on_hand), 0) from public.parts where active)::int units_on_hand,
  (select count(*) from public.restock_tasks where status in ('alerted','registered_in_sap','ordered'))::int open_tasks,
  (select count(*) from public.stock_movements where status = 'pending')::int pending_logs,
  (select count(*) from public.data_issues where status = 'open')::int open_issues,
  (select count(*) from public.parts where active and image_path is null)::int parts_without_photo,
  (select count(*) from public.parts where active and machine_id is null)::int parts_without_machine,
  (select coalesce(sum(qty_on_hand * unit_price), 0) from public.parts where active)::numeric stock_value;

create view public.stock_by_machine with (security_invoker = true) as
select coalesce(m.name, 'Unassigned') machine,
       count(*)::int parts,
       count(*) filter (where p.stock_status = 'out')::int out_of_stock,
       count(*) filter (where p.stock_status = 'risk')::int at_risk,
       count(*) filter (where p.stock_status = 'ok')::int in_stock,
       count(*) filter (where p.stock_status = 'unknown')::int qty_unknown
from public.parts p left join public.machines m on m.id = p.machine_id
where p.active
group by 1 order by parts desc;

create view public.usage_by_category with (security_invoker = true) as
select coalesce(p.category, 'Other') category, count(*)::int parts,
       count(*) filter (where p.stock_status in ('out','risk'))::int low_or_out
from public.parts p where p.active group by 1 order by parts desc;
