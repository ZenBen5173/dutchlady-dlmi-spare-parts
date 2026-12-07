-- Admin-only bulk import of the cleaned Master List + LogBook (structured JSON, no raw SQL)
create or replace function public.admin_import(payload jsonb, p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_parts int; n_moves int; n_issues int;
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;

  if p_replace then
    truncate public.stock_movements, public.data_issues, public.part_codes, public.restock_tasks,
      public.stock_count_lines, public.stock_counts, public.parts, public.stations, public.machines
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

  insert into public.parts (code, description, category, brand, standard, size, qty_on_hand, unit, bin,
                            machine_id, station_id, is_food_contact)
  select p->>'code', p->>'description', p->>'category', p->>'brand', p->>'standard', p->>'size',
         (p->>'qty')::int, coalesce(p->>'unit', 'pcs'), p->>'bin',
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

revoke execute on function public.admin_import from public, anon;
grant execute on function public.admin_import to authenticated;
alter function public.admin_import set statement_timeout = '120s';
