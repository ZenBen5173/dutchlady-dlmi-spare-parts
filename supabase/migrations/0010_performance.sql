-- Performance: evaluate auth.uid() once per query, and index every foreign key the advisor flagged.
alter policy "own notifications" on public.notifications using (user_id = (select auth.uid()));
alter policy "mark own read" on public.notifications using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create index if not exists calendar_events_machine_id_idx on public.calendar_events(machine_id);
create index if not exists calendar_events_supplier_id_idx on public.calendar_events(supplier_id);
create index if not exists data_issues_part_id_idx on public.data_issues(part_id);
create index if not exists data_issues_resolved_by_idx on public.data_issues(resolved_by);
create index if not exists kit_parts_part_id_idx on public.kit_parts(part_id);
create index if not exists kits_created_by_idx on public.kits(created_by);
create index if not exists kits_machine_id_idx on public.kits(machine_id);
create index if not exists kits_station_id_idx on public.kits(station_id);
create index if not exists parts_station_id_idx on public.parts(station_id);
create index if not exists parts_supplier_id_idx on public.parts(supplier_id);
create index if not exists restock_tasks_ordered_by_idx on public.restock_tasks(ordered_by);
create index if not exists restock_tasks_received_by_idx on public.restock_tasks(received_by);
create index if not exists restock_tasks_registered_by_idx on public.restock_tasks(registered_by);
create index if not exists service_plan_parts_part_id_idx on public.service_plan_parts(part_id);
create index if not exists service_plans_created_by_idx on public.service_plans(created_by);
create index if not exists service_plans_machine_id_idx on public.service_plans(machine_id);
create index if not exists stock_count_lines_part_id_idx on public.stock_count_lines(part_id);
create index if not exists stock_counts_counted_by_idx on public.stock_counts(counted_by);
create index if not exists stock_movements_machine_id_idx on public.stock_movements(machine_id);
create index if not exists stock_movements_station_id_idx on public.stock_movements(station_id);
create index if not exists warranty_claims_updated_by_idx on public.warranty_claims(updated_by);
