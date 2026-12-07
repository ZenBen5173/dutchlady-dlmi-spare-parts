-- Demo data generator (clearly labelled, removable), holiday calendar, procedure drafts,
-- Microsoft Teams alerts, end-of-shift reminder and a read-only Power BI role.

alter table public.suppliers add column if not exists is_demo boolean not null default false;
alter table public.calendar_events add column if not exists is_demo boolean not null default false;
alter table public.kits add column if not exists is_demo boolean not null default false;
alter table public.service_plans add column if not exists is_demo boolean not null default false;
alter table public.parts add column if not exists demo_defaults boolean not null default false;
-- simulated history has no running balance
alter table public.stock_movements alter column balance_after drop not null;
alter table public.stock_movements add constraint balance_known check (balance_after is not null or is_simulated);

-- ---------------------------------------------------------------- demo data
create or replace function public.admin_clear_demo() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_mv int;
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  delete from public.stock_movements where is_simulated;
  get diagnostics n_mv = row_count;
  update public.parts set supplier_id = null where supplier_id in (select id from public.suppliers where is_demo);
  delete from public.suppliers where is_demo;
  update public.parts set unit_price = null, price_estimated = false where price_estimated;
  update public.parts set warranty_months = null, shelf_life_months = null, demo_defaults = false where demo_defaults;
  delete from public.calendar_events where is_demo;
  delete from public.kits where is_demo;
  delete from public.service_plans where is_demo;
  delete from public.app_settings where key = 'demo_data';
  return jsonb_build_object('movements_removed', n_mv);
end $$;

create or replace function public.admin_generate_demo() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_oem int; v_bear int; v_pneu int; v_sens int; v_gen int;
  v_techs uuid[]; v_names text[]; v_ti int;
  r record; k record;
  v_cycle int; v_d date; v_n int := 0; v_kit int; v_plan int; v_machine int;
  v_parts bigint[];
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  perform public.admin_clear_demo();
  perform setseed(0.42);

  -- placeholder suppliers (names say they are placeholders; Tetra Pak is the OEM of the listed parts)
  insert into public.suppliers (name, lead_time_days, shipping_cost, is_oem, is_demo, notes) values
    ('Tetra Pak (OEM) - demo lead time', 42, 350, true, true, 'DEMO: lead time and shipping cost are assumptions'),
    ('Placeholder: Bearing & Seal Distributor', 7, 40, false, true, 'DEMO placeholder supplier'),
    ('Placeholder: Pneumatics Distributor', 10, 60, false, true, 'DEMO placeholder supplier'),
    ('Placeholder: Sensors & Automation Distributor', 14, 80, false, true, 'DEMO placeholder supplier'),
    ('Placeholder: General Industrial Supply', 5, 25, false, true, 'DEMO placeholder supplier');
  select id into v_oem from public.suppliers where is_demo and is_oem;
  select id into v_bear from public.suppliers where is_demo and name like '%Bearing%';
  select id into v_pneu from public.suppliers where is_demo and name like '%Pneumatics%';
  select id into v_sens from public.suppliers where is_demo and name like '%Sensors%';
  select id into v_gen from public.suppliers where is_demo and name like '%General%';

  update public.parts set supplier_id = case
      when upper(brand) in ('FESTO','SMC','NORGREN') then v_pneu
      when upper(brand) in ('SICK','OMRON','IFM','OPTEX','SIEMENS','DANFOSS') then v_sens
      when upper(brand) in ('SKF','INA','NSK','FAG') then v_bear
      when category in ('Bearing','Seal','O-ring','Gasket','Belt') then v_bear
      when category in ('Fastener','Spring','Ring') then v_gen
      else v_oem end
  where supplier_id is null;

  -- estimated prices in RM, flagged as estimates
  update public.parts set price_estimated = true, unit_price = round(((case category
      when 'Bearing' then 85 when 'Seal' then 45 when 'O-ring' then 8 when 'Belt' then 120
      when 'Sensor' then 650 when 'Valve' then 420 when 'Cylinder' then 780 when 'Gasket' then 30
      when 'Fastener' then 4 when 'Shaft' then 260 when 'Bushing' then 35 when 'Spring' then 12
      when 'Ring' then 10 when 'Roller' then 150 else 60 end) * (0.6 + random() * 0.9))::numeric, 2)
  where unit_price is null;

  update public.parts set demo_defaults = true,
         warranty_months = case when category in ('Sensor','Valve','Cylinder') then 12 else warranty_months end,
         shelf_life_months = case when category in ('Seal','O-ring','Gasket') then 36 else shelf_life_months end
  where warranty_months is null and shelf_life_months is null
    and category in ('Sensor','Valve','Cylinder','Seal','O-ring','Gasket');

  select array_agg(id order by username), array_agg(coalesce(full_name, username) order by username)
    into v_techs, v_names from public.profiles where role = 'technician' and active;
  if v_techs is null then
    select array_agg(id), array_agg(coalesce(full_name, username)) into v_techs, v_names from public.profiles where role = 'admin';
  end if;

  -- 1) wear parts that are replaced on a fairly regular cycle
  for r in select id, machine_id, station_id from public.parts
           where active and not qty_unknown and category in ('Seal','O-ring','Belt','Bearing','Gasket','Roller','Bushing')
           order by random() limit 45 loop
    v_cycle := 30 + floor(random() * 90)::int;
    v_d := current_date - 365 + floor(random() * v_cycle)::int;
    while v_d < current_date loop
      v_ti := 1 + floor(random() * array_length(v_techs, 1))::int;
      insert into public.stock_movements (part_id, user_id, actor_name, type, qty, machine_id, station_id, reason, status, source, is_simulated, created_at, completed_at)
      values (r.id, v_techs[v_ti], v_names[v_ti], 'take', -(1 + (random() < 0.3)::int), r.machine_id, r.station_id,
              'Planned replacement', 'complete', 'simulated', true,
              v_d + time '08:00' + random() * interval '9 hours', v_d + time '18:00');
      v_n := v_n + 1;
      v_d := v_d + greatest(7, round(v_cycle * (0.88 + random() * 0.24))::int);
    end loop;
  end loop;

  -- 2) groups of parts that are always replaced together (become kits)
  for k in select s.id station_id, s.machine_id, s.name station, m.name machine
           from public.stations s join public.machines m on m.id = s.machine_id
           where (select count(*) from public.parts p where p.station_id = s.id and not p.qty_unknown) >= 3
           order by random() limit 6 loop
    select array_agg(id) into v_parts from (
      select id from public.parts where station_id = k.station_id and not qty_unknown and active order by random() limit 3) x;
    insert into public.kits (name, description, machine_id, station_id, is_demo)
    values ('Demo kit: ' || k.machine || ' ' || k.station || ' service set',
            'Simulated: these parts were replaced together on the same day.', k.machine_id, k.station_id, true)
    returning id into v_kit;
    insert into public.kit_parts (kit_id, part_id, qty) select v_kit, unnest(v_parts), 1;
    v_cycle := 45 + floor(random() * 45)::int;
    v_d := current_date - 365 + floor(random() * v_cycle)::int;
    while v_d < current_date loop
      v_ti := 1 + floor(random() * array_length(v_techs, 1))::int;
      insert into public.stock_movements (part_id, user_id, actor_name, type, qty, machine_id, station_id, reason, status, source, is_simulated, created_at, completed_at)
      select pid, v_techs[v_ti], v_names[v_ti], 'take', -1, k.machine_id, k.station_id, 'Planned replacement', 'complete', 'simulated', true,
             v_d + time '09:00', v_d + time '18:00'
      from unnest(v_parts) pid;
      v_n := v_n + array_length(v_parts, 1);
      v_d := v_d + greatest(14, round(v_cycle * (0.9 + random() * 0.2))::int);
    end loop;
  end loop;

  -- 3) sporadic breakdown usage
  select array_agg(id) into v_parts from public.parts where active and not qty_unknown;
  insert into public.stock_movements (part_id, user_id, actor_name, type, qty, machine_id, station_id, reason, status, source, is_simulated, created_at, completed_at)
  select p.id, v_techs[x.ti], v_names[x.ti], 'take', -1, p.machine_id, p.station_id,
         (array['Breakdown','Wear','Damaged','Preventive maintenance'])[1 + floor(random() * 4)::int],
         'complete', 'simulated', true, x.ts, x.ts + interval '1 hour'
  from (select current_date - 365 + random() * interval '365 days' + interval '8 hours' ts,
               v_parts[1 + floor(random() * array_length(v_parts, 1))::int] pid,
               1 + floor(random() * array_length(v_techs, 1))::int ti
        from generate_series(1, 250) g) x
  join public.parts p on p.id = x.pid;
  v_n := v_n + 250;

  -- 4) parts that failed well inside their warranty
  for r in select id, machine_id, station_id from public.parts
           where active and not qty_unknown and warranty_months is not null order by random() limit 8 loop
    v_d := current_date - 300 + floor(random() * 200)::int;
    insert into public.stock_movements (part_id, user_id, actor_name, type, qty, machine_id, station_id, reason, status, source, is_simulated, created_at, completed_at)
    values (r.id, v_techs[1], v_names[1], 'take', -1, r.machine_id, r.station_id, 'Planned replacement', 'complete', 'simulated', true, v_d + time '10:00', v_d + time '11:00'),
           (r.id, v_techs[array_length(v_techs, 1)], v_names[array_length(v_names, 1)], 'take', -1, r.machine_id, r.station_id, 'Failed early', 'complete', 'simulated', true,
            v_d + (20 + floor(random() * 100)::int) + time '14:00', v_d + 121 + time '15:00');
    v_n := v_n + 2;
  end loop;

  -- calendar: planned machine shutdown + a service plan for it
  select id into v_machine from public.machines where name ilike '%A3S%' limit 1;
  v_machine := coalesce(v_machine, (select min(id) from public.machines));
  insert into public.calendar_events (title, kind, machine_id, starts_on, ends_on, is_demo)
  values ('Demo: planned shutdown and service', 'shutdown', v_machine, date '2027-01-15', date '2027-01-16', true);
  insert into public.service_plans (title, machine_id, planned_on, notes, is_demo)
  values ('Demo: annual service', v_machine, date '2027-01-15', 'Simulated plan. Parts are picked from wear cycles that fall due around this date.', true)
  returning id into v_plan;
  insert into public.service_plan_parts (plan_id, part_id, qty)
  select v_plan, part_id, greatest(1, round(avg_qty))::int from public.part_wear_cycles
  where machine_id = v_machine order by next_due limit 8
  on conflict do nothing;
  insert into public.service_plan_parts (plan_id, part_id, qty)
  select v_plan, kp.part_id, kp.qty from public.kit_parts kp join public.kits k2 on k2.id = kp.kit_id
  where k2.is_demo and k2.machine_id = v_machine
  on conflict do nothing;

  insert into public.app_settings (key, value) values ('demo_data', now()::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('movements_added', v_n);
end $$;

revoke execute on function public.admin_clear_demo, public.admin_generate_demo from public, anon;
grant execute on function public.admin_clear_demo, public.admin_generate_demo to authenticated;

-- everyone can see whether demo data is loaded (for the banner)
create or replace function public.demo_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.my_role() is null then null else jsonb_build_object(
    'loaded_at', (select value from public.app_settings where key = 'demo_data'),
    'movements', (select count(*) from public.stock_movements where is_simulated)) end
$$;
revoke execute on function public.demo_status from public, anon;
grant execute on function public.demo_status to authenticated;

-- --------------------------------------------------------- holiday calendar
insert into public.calendar_events (title, kind, starts_on, ends_on) values
  ('Christmas Day', 'holiday', '2026-12-25', '2026-12-25'),
  ('Supplier year-end shutdown (assumed)', 'holiday', '2026-12-24', '2027-01-02'),
  ('New Year''s Day', 'holiday', '2027-01-01', '2027-01-01'),
  ('Chinese New Year', 'holiday', '2027-02-06', '2027-02-07'),
  ('Hari Raya Aidilfitri (approx.)', 'holiday', '2027-03-10', '2027-03-11');

-- ------------------------------------------------------- procedure drafts
insert into public.procedures (doc_no, title, purpose, steps) values
('DLMI-SP-01', 'Taking a spare part from the store',
 'Make sure every part that leaves the store is recorded at the moment it is taken.',
 '["Search the part by code, maker number or words, or scan the bin label.","Check the photo and bin match the part in your hand.","Tap Take, enter the quantity, machine, station and reason.","If you are in a hurry during a breakdown, use Quick grab and finish the log before the end of your shift.","If the app says the quantity is unknown, ask the storekeeper to count it first."]'),
('DLMI-SP-02', 'Receiving parts into the store',
 'Keep stock levels correct when an order arrives.',
 '["Check the delivery against the purchase order number on the restock task.","Count the parts and check for damage.","Open the restock task and tap Received, entering the quantity.","Put the parts in the bin shown in the app. Update the bin if it has moved."]'),
('DLMI-SP-03', 'Reordering parts',
 'Order parts before they run out, using the reorder suggestions.',
 '["Every Monday open Planning > Reorder.","Review parts marked Order now and the suggested quantity.","Group parts by supplier in Combined orders to save shipping.","Register the request in SAP, then mark the task Registered in SAP.","After the PO is raised, mark the task Ordered and enter the PO number."]'),
('DLMI-SP-04', 'Monthly stock count',
 'Find and fix differences between the app and the shelf.',
 '["Open Stock count and choose the bins to count.","Count each part and enter the number you see.","Review the differences, then post the count.","Parts with an unknown quantity become known after their first count."]'),
('DLMI-SP-05', 'Urgent breakdown',
 'Get the line running while keeping the record complete.',
 '["Take the part and use Quick grab in the app.","If the part is out of stock, check Equivalent parts on the part page.","Tell the storekeeper so a restock task is raised.","Complete the pending log before the end of the shift. The app reminds you at 6 pm."]')
on conflict (doc_no) do nothing;

-- ------------------------------------------------------ Microsoft Teams alerts
create extension if not exists pg_net with schema extensions;

create or replace function public.post_teams(p_title text, p_text text, p_link text default null) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_app text; v_actions jsonb := '[]'::jsonb;
begin
  select value into v_url from public.app_settings where key = 'teams_webhook_url';
  if coalesce(v_url, '') = '' then return null; end if;
  select value into v_app from public.app_settings where key = 'app_url';
  if coalesce(v_app, '') <> '' and p_link is not null then
    v_actions := jsonb_build_array(jsonb_build_object('type', 'Action.OpenUrl', 'title', 'Open in app', 'url', rtrim(v_app, '/') || p_link));
  end if;
  return net.http_post(
    url := v_url,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('type', 'message', 'attachments', jsonb_build_array(jsonb_build_object(
      'contentType', 'application/vnd.microsoft.card.adaptive',
      'content', jsonb_build_object(
        '$schema', 'http://adaptivecards.io/schemas/adaptive-card.json', 'type', 'AdaptiveCard', 'version', '1.4',
        'body', jsonb_build_array(
          jsonb_build_object('type', 'TextBlock', 'size', 'Medium', 'weight', 'Bolder', 'text', p_title),
          jsonb_build_object('type', 'TextBlock', 'wrap', true, 'text', p_text)),
        'actions', v_actions)))));
end $$;
revoke execute on function public.post_teams from public, anon, authenticated;

create or replace function public.teams_on_restock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_part public.parts;
begin
  select * into v_part from public.parts where id = new.part_id;
  begin
    perform public.post_teams('Restock needed: ' || v_part.code,
      coalesce(v_part.description, '') || ' is down to ' || new.trigger_qty || ' (bin ' || coalesce(v_part.bin, '-') || '). Please register it in SAP.',
      '/tasks');
  exception when others then null; -- an alert must never block a stock movement
  end;
  return new;
end $$;
revoke execute on function public.teams_on_restock from public, anon, authenticated;
drop trigger if exists restock_teams on public.restock_tasks;
create trigger restock_teams after insert on public.restock_tasks for each row execute function public.teams_on_restock();

create or replace function public.admin_test_teams() returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  return public.post_teams('DLMI Spare Parts: test message', 'Teams alerts are working. Restock alerts will appear in this channel.', '/tasks');
end $$;
revoke execute on function public.admin_test_teams from public, anon;
grant execute on function public.admin_test_teams to authenticated;

-- ------------------------------------------------ end-of-shift reminder
create extension if not exists pg_cron;

create or replace function public.remind_pending_logs() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.notifications (user_id, kind, title, body, link)
  select user_id, 'reminder', 'You have ' || count(*) || ' unfinished log' || case when count(*) > 1 then 's' else '' end,
         'Please complete them before the end of your shift.', '/pending'
  from public.stock_movements where status = 'pending' and user_id is not null
  group by user_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remind_pending_logs from public, anon, authenticated;
select cron.schedule('dlmi-shift-reminder', '0 10 * * *', 'select public.remind_pending_logs()'); -- 18:00 Malaysia time

-- ------------------------------------------------ read-only Power BI role
-- Created without a password. To use it, an admin sets one in the Supabase SQL editor:
--   alter role powerbi_reader with login password '<choose one>';
do $$ begin
  if not exists (select from pg_roles where rolname = 'powerbi_reader') then create role powerbi_reader nologin; end if;
end $$;
grant usage on schema public to powerbi_reader;
do $$
declare t text;
begin
  foreach t in array array['parts','stock_movements','machines','stations','suppliers','restock_tasks','calendar_events',
                           'kits','kit_parts','service_plans','service_plan_parts','warranty_claims','data_issues'] loop
    execute format('grant select on public.%I to powerbi_reader', t);
    execute format('drop policy if exists "powerbi read" on public.%I', t);
    execute format('create policy "powerbi read" on public.%I for select to powerbi_reader using (true)', t);
  end loop;
  foreach t in array array['part_forecast','part_risk','weekly_usage','dashboard_kpis','stock_by_machine','usage_by_part',
                           'usage_by_station','usage_by_category','reorder_suggestions','dead_stock','part_wear_cycles',
                           'part_pairs','warranty_candidates','supplier_quality','data_issue_summary'] loop
    execute format('grant select on public.%I to powerbi_reader', t);
  end loop;
end $$;
