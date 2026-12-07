-- Planning: suppliers detail, calendar, kits, service plans, warranty claims, procedures, settings
alter table public.suppliers add column if not exists shipping_cost numeric(10,2) not null default 0;
alter table public.suppliers add column if not exists is_oem boolean not null default false;
alter table public.parts add column if not exists price_estimated boolean not null default false;

create table public.calendar_events (
  id serial primary key,
  title text not null,
  kind text not null default 'holiday', -- holiday | shutdown | supplier_holiday
  supplier_id int references public.suppliers(id) on delete cascade,
  machine_id int references public.machines(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  check (ends_on >= starts_on)
);

create table public.kits (
  id serial primary key,
  name text not null,
  description text,
  machine_id int references public.machines(id) on delete set null,
  station_id int references public.stations(id) on delete set null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.kit_parts (
  kit_id int not null references public.kits(id) on delete cascade,
  part_id bigint not null references public.parts(id) on delete cascade,
  qty int not null default 1 check (qty > 0),
  primary key (kit_id, part_id)
);

create table public.service_plans (
  id serial primary key,
  title text not null,
  machine_id int references public.machines(id) on delete set null,
  planned_on date not null,
  notes text,
  status text not null default 'planned', -- planned | done | cancelled
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.service_plan_parts (
  plan_id int not null references public.service_plans(id) on delete cascade,
  part_id bigint not null references public.parts(id) on delete cascade,
  qty int not null default 1 check (qty > 0),
  primary key (plan_id, part_id)
);

create table public.warranty_claims (
  movement_id bigint primary key references public.stock_movements(id) on delete cascade,
  status text not null default 'claimed', -- claimed | rejected | not_claimed | approved
  note text,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.procedures (
  id serial primary key,
  doc_no text unique not null,
  title text not null,
  version text not null default '1.0',
  status text not null default 'draft', -- draft | approved
  approved_on date,
  approved_by text,
  purpose text,
  steps jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table public.app_settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

alter table public.calendar_events enable row level security;
alter table public.kits enable row level security;
alter table public.kit_parts enable row level security;
alter table public.service_plans enable row level security;
alter table public.service_plan_parts enable row level security;
alter table public.warranty_claims enable row level security;
alter table public.procedures enable row level security;
alter table public.app_settings enable row level security;

create policy "read calendar" on public.calendar_events for select to authenticated using (public.my_role() is not null);
create policy "plan calendar" on public.calendar_events for all to authenticated
  using (public.has_role(array['admin','buyer','storekeeper']::public.app_role[])) with check (public.has_role(array['admin','buyer','storekeeper']::public.app_role[]));
create policy "read kits" on public.kits for select to authenticated using (public.my_role() is not null);
create policy "edit kits" on public.kits for all to authenticated
  using (public.has_role(array['admin','buyer','storekeeper']::public.app_role[])) with check (public.has_role(array['admin','buyer','storekeeper']::public.app_role[]));
create policy "read kit parts" on public.kit_parts for select to authenticated using (public.my_role() is not null);
create policy "edit kit parts" on public.kit_parts for all to authenticated
  using (public.has_role(array['admin','buyer','storekeeper']::public.app_role[])) with check (public.has_role(array['admin','buyer','storekeeper']::public.app_role[]));
create policy "read plans" on public.service_plans for select to authenticated using (public.my_role() is not null);
create policy "edit plans" on public.service_plans for all to authenticated
  using (public.has_role(array['admin','buyer','storekeeper']::public.app_role[])) with check (public.has_role(array['admin','buyer','storekeeper']::public.app_role[]));
create policy "read plan parts" on public.service_plan_parts for select to authenticated using (public.my_role() is not null);
create policy "edit plan parts" on public.service_plan_parts for all to authenticated
  using (public.has_role(array['admin','buyer','storekeeper']::public.app_role[])) with check (public.has_role(array['admin','buyer','storekeeper']::public.app_role[]));
create policy "read claims" on public.warranty_claims for select to authenticated using (public.my_role() is not null);
create policy "edit claims" on public.warranty_claims for all to authenticated
  using (public.has_role(array['admin','buyer']::public.app_role[])) with check (public.has_role(array['admin','buyer']::public.app_role[]));
create policy "read procedures" on public.procedures for select to authenticated using (public.my_role() is not null);
create policy "edit procedures" on public.procedures for all to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));
create policy "admin settings" on public.app_settings for all to authenticated
  using (public.has_role(array['admin']::public.app_role[])) with check (public.has_role(array['admin']::public.app_role[]));

-- =====================================================================
-- Wear-and-tear: parts replaced on a regular cycle
-- =====================================================================
create or replace view public.part_wear_cycles with (security_invoker = true) as
with ev as (
  select part_id, created_at::date d, sum(-qty) q
  from public.stock_movements where type = 'take'
  group by 1, 2
),
iv as (
  select part_id, d, q, d - lag(d) over (partition by part_id order by d) gap
  from ev
),
st as (
  select part_id, count(*) events, count(gap) n_gaps, avg(gap) avg_gap, stddev_samp(gap) sd_gap,
         max(d) last_d, avg(q) avg_qty
  from iv group by part_id
)
select p.id part_id, p.code, p.description, p.image_path, p.qty_on_hand, p.machine_id, p.station_id,
       s.events, round(s.avg_gap)::int cycle_days,
       round(coalesce(s.sd_gap / nullif(s.avg_gap, 0), 0), 2) variability,
       round(s.avg_qty, 1) avg_qty,
       s.last_d last_replaced,
       (s.last_d + round(s.avg_gap)::int) next_due,
       (s.last_d + round(s.avg_gap)::int) - coalesce(p.lead_time_days, sup.lead_time_days, 14) - 7 order_by,
       coalesce(p.lead_time_days, sup.lead_time_days, 14) lead_time_days
from st s
join public.parts p on p.id = s.part_id
left join public.suppliers sup on sup.id = p.supplier_id
where s.n_gaps >= 2 and s.avg_gap >= 7
  and coalesce(s.sd_gap / nullif(s.avg_gap, 0), 0) <= 0.45;

-- =====================================================================
-- Parts that go together: taken on the same day for the same machine
-- =====================================================================
create or replace view public.part_pairs with (security_invoker = true) as
with ev as (
  select distinct part_id, created_at::date d, coalesce(machine_id, 0) m
  from public.stock_movements where type = 'take'
),
cnt as (select part_id, count(*) n from ev group by part_id),
pairs as (
  select a.part_id a, b.part_id b, count(*) together
  from ev a join ev b on a.d = b.d and a.m = b.m and a.part_id < b.part_id
  group by 1, 2
)
select pr.a part_a, pa.code code_a, pa.description desc_a,
       pr.b part_b, pb.code code_b, pb.description desc_b,
       pr.together, ca.n events_a, cb.n events_b,
       round(pr.together::numeric / least(ca.n, cb.n), 2) confidence,
       pa.machine_id
from pairs pr
join cnt ca on ca.part_id = pr.a
join cnt cb on cb.part_id = pr.b
join public.parts pa on pa.id = pr.a
join public.parts pb on pb.id = pr.b
where pr.together >= 2 and pr.together::numeric / least(ca.n, cb.n) >= 0.6;

-- =====================================================================
-- Reorder suggestions: Croston/SBA rate, lead time stretched by holidays
-- and shutdowns, Poisson safety stock, shelf-life cap
-- =====================================================================
create or replace view public.reorder_suggestions with (security_invoker = true) as
with base as (
  select r.*, p.supplier_id, p.reorder_point, p.restock_qty, p.unit_price, p.price_estimated,
         p.shelf_life_months, p.warranty_months, p.threshold, p.unit, p.image_path,
         sup.name supplier_name, sup.shipping_cost
  from public.part_risk r
  join public.parts p on p.id = r.part_id
  left join public.suppliers sup on sup.id = p.supplier_id
),
hol as (
  -- distinct holiday days that fall inside the lead-time window (overlapping events counted once)
  select b.part_id, count(distinct g.d)::int holiday_days
  from base b
  left join public.calendar_events e
    on e.kind in ('holiday','supplier_holiday')
   and (e.supplier_id is null or e.supplier_id = b.supplier_id)
   and e.starts_on <= current_date + b.lead_time_days and e.ends_on >= current_date
  left join lateral generate_series(greatest(e.starts_on, current_date)::timestamp,
                                    least(e.ends_on, current_date + b.lead_time_days)::timestamp,
                                    interval '1 day') g(d) on e.id is not null
  group by b.part_id
),
calc as (
  select b.*, h.holiday_days, b.lead_time_days + h.holiday_days effective_lead_days,
         b.daily_rate * (b.lead_time_days + h.holiday_days) lead_demand
  from base b join hol h on h.part_id = b.part_id
)
select c.part_id, c.code, c.description, c.image_path, c.qty_on_hand, c.stock_status, c.is_critical, c.unit,
       c.supplier_id, c.supplier_name, c.shipping_cost, c.unit_price, c.price_estimated,
       c.daily_rate, c.days_of_cover, c.runout_date, c.lead_time_days, c.holiday_days, c.effective_lead_days,
       c.reorder_point manual_reorder_point,
       greatest(c.threshold, ceil(c.lead_demand + 1.65 * sqrt(c.lead_demand)))::int suggested_reorder_point,
       coalesce(c.reorder_point, greatest(c.threshold, ceil(c.lead_demand + 1.65 * sqrt(c.lead_demand)))::int) effective_reorder_point,
       -- order enough for lead time + 60 days, at least the restock amount, capped by shelf life
       least(
         greatest(c.restock_qty, ceil(c.daily_rate * (c.effective_lead_days + 60)) - c.qty_on_hand)::int,
         case when c.shelf_life_months is not null and c.daily_rate > 0
              then greatest(1, floor(c.daily_rate * c.shelf_life_months * 30))::int else 100000 end
       ) suggested_order_qty,
       c.shelf_life_months,
       (c.stock_status <> 'unknown' and (
          c.qty_on_hand <= coalesce(c.reorder_point, greatest(c.threshold, ceil(c.lead_demand + 1.65 * sqrt(c.lead_demand)))::int)
       )) needs_order,
       case when c.daily_rate > 0
            then current_date + greatest(0, floor((c.qty_on_hand - coalesce(c.reorder_point,
                   greatest(c.threshold, ceil(c.lead_demand + 1.65 * sqrt(c.lead_demand)))::int)) / c.daily_rate))::int
       end order_by_date
from calc c;

-- =====================================================================
-- Dead stock: on the shelf, not used for a long time or machine retired
-- =====================================================================
create or replace view public.dead_stock with (security_invoker = true) as
select p.id part_id, p.code, p.description, p.image_path, p.qty_on_hand, p.unit, p.bin, p.machine_id,
       m.name machine, coalesce(m.in_use, true) machine_in_use,
       lm.last_used, (current_date - lm.last_used::date) days_idle,
       p.unit_price, p.price_estimated, round(p.qty_on_hand * coalesce(p.unit_price, 0), 2) value_tied_up
from public.parts p
left join public.machines m on m.id = p.machine_id
left join lateral (
  select max(created_at) last_used from public.stock_movements mv
  where mv.part_id = p.id and mv.type = 'take'
) lm on true
where p.active and p.qty_on_hand > 0 and not p.qty_unknown;

-- =====================================================================
-- Warranty: a part replaced again before its warranty ran out
-- =====================================================================
create or replace view public.warranty_candidates with (security_invoker = true) as
with t as (
  select mv.id movement_id, mv.part_id, mv.machine_id, mv.station_id, mv.created_at, mv.reason, -mv.qty qty,
         lag(mv.created_at) over (partition by mv.part_id, coalesce(mv.machine_id, 0) order by mv.created_at) prev_at
  from public.stock_movements mv where mv.type = 'take'
)
select t.movement_id, t.part_id, p.code, p.description, p.image_path, t.machine_id, t.station_id,
       t.created_at failed_on, t.prev_at installed_on,
       (t.created_at::date - t.prev_at::date) days_in_service,
       p.warranty_months, p.supplier_id, s.name supplier_name, t.reason,
       coalesce(wc.status, 'claimable') claim_status, wc.note claim_note
from t
join public.parts p on p.id = t.part_id
left join public.suppliers s on s.id = p.supplier_id
left join public.warranty_claims wc on wc.movement_id = t.movement_id
where t.prev_at is not null and p.warranty_months is not null
  and (t.created_at::date - t.prev_at::date) < p.warranty_months * 30;

create or replace view public.supplier_quality with (security_invoker = true) as
select supplier_id, supplier_name, count(*)::int early_failures,
       count(distinct part_id)::int parts_affected,
       round(avg(days_in_service))::int avg_days_in_service
from public.warranty_candidates
where supplier_id is not null
group by 1, 2 order by early_failures desc;

-- Equivalents: other catalogue parts with the same standard, or same category + size
create or replace function public.part_equivalents(p_part_id bigint)
returns table (part_id bigint, code text, description text, qty_on_hand int, sourcing public.sourcing_flag, match text)
language sql stable security invoker set search_path = public as $$
  with me as (select * from public.parts where id = p_part_id)
  select p.id, p.code, p.description, p.qty_on_hand, p.sourcing,
         case when p.standard is not null and p.standard = me.standard then 'Same standard ' || me.standard
              else 'Same type and size ' || me.size end
  from public.parts p, me
  where p.id <> me.id and p.active
    and ((me.standard is not null and p.standard = me.standard)
      or (me.size is not null and p.size = me.size and p.category = me.category))
  order by p.qty_on_hand desc
  limit 10
$$;

-- fuzzy part search for chat logging
create or replace function public.search_parts_fuzzy(q text, lim int default 5)
returns table (id bigint, code text, description text, qty_on_hand int, qty_unknown boolean, machine_id int, station_id int, image_path text, score real)
language sql stable security invoker set search_path = public as $$
  select p.id, p.code, p.description, p.qty_on_hand, p.qty_unknown, p.machine_id, p.station_id, p.image_path,
         greatest(word_similarity(lower(q), p.search_text), similarity(lower(q), p.search_text)) score
  from public.parts p
  where p.active and (lower(q) <% p.search_text or p.search_text ilike '%' || lower(q) || '%')
  order by score desc, p.qty_on_hand desc
  limit lim
$$;
grant execute on function public.part_equivalents, public.search_parts_fuzzy to authenticated;
revoke execute on function public.part_equivalents, public.search_parts_fuzzy from anon;
