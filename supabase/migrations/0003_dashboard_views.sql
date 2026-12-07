-- Summary views for the dashboard and admin pages (security_invoker so RLS applies)
create or replace view public.data_issue_summary with (security_invoker = true) as
select coalesce(field, '?') field, status, count(*)::int n
from public.data_issues group by 1, 2;

create or replace view public.dashboard_kpis with (security_invoker = true) as
select
  (select count(*) from public.parts where active)::int total_parts,
  (select count(*) from public.parts where active and stock_status = 'out')::int out_of_stock,
  (select count(*) from public.parts where active and stock_status = 'risk')::int at_risk,
  (select count(*) from public.parts where active and stock_status = 'ok')::int in_stock,
  (select coalesce(sum(qty_on_hand), 0) from public.parts where active)::int units_on_hand,
  (select count(*) from public.restock_tasks where status in ('alerted','registered_in_sap','ordered'))::int open_tasks,
  (select count(*) from public.stock_movements where status = 'pending')::int pending_logs,
  (select count(*) from public.data_issues where status = 'open')::int open_issues,
  (select count(*) from public.parts where active and image_path is null)::int parts_without_photo,
  (select count(*) from public.parts where active and machine_id is null)::int parts_without_machine,
  (select coalesce(sum(qty_on_hand * unit_price), 0) from public.parts where active)::numeric stock_value;

create or replace view public.stock_by_machine with (security_invoker = true) as
select coalesce(m.name, 'Unassigned') machine,
       count(*)::int parts,
       count(*) filter (where p.stock_status = 'out')::int out_of_stock,
       count(*) filter (where p.stock_status = 'risk')::int at_risk,
       count(*) filter (where p.stock_status = 'ok')::int in_stock
from public.parts p left join public.machines m on m.id = p.machine_id
where p.active
group by 1 order by parts desc;

create or replace view public.usage_by_part with (security_invoker = true) as
select p.id part_id, p.code, p.description, p.qty_on_hand,
       sum(-mv.qty)::int qty_out, count(*)::int withdrawals, max(mv.created_at) last_used
from public.stock_movements mv join public.parts p on p.id = mv.part_id
where mv.type = 'take'
group by p.id order by qty_out desc;

create or replace view public.usage_by_station with (security_invoker = true) as
select coalesce(m.name, 'Unassigned') machine, coalesce(s.name, 'Unassigned') station,
       sum(-mv.qty)::int qty_out, count(*)::int withdrawals
from public.stock_movements mv
left join public.machines m on m.id = mv.machine_id
left join public.stations s on s.id = mv.station_id
where mv.type = 'take'
group by 1, 2 order by qty_out desc;

create or replace view public.usage_by_category with (security_invoker = true) as
select coalesce(p.category, 'Other') category, count(*)::int parts,
       count(*) filter (where p.stock_status <> 'ok')::int low_or_out
from public.parts p where p.active group by 1 order by parts desc;
