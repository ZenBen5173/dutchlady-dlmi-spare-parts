-- DLMI is a standalone system now — SAP is no longer part of the restock flow.
-- This migration removes the last SAP wording from database text and lets a
-- storekeeper mark an alerted task as Ordered directly (no SAP step in between).
--
-- The 'registered_in_sap' enum value is intentionally KEPT so old task rows stay
-- valid; the app shows those rows as "Alerted". Nothing here drops the value.

-- 1) Out-of-stock notification: "Register … in SAP." -> "Order … now."
--    (same function as 0004_unknown_qty.sql, only the notify text on line below changes)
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
      'Out of stock: ' || v_part.code, 'Order ' || coalesce(v_part.description, v_part.code) || ' now.', '/tasks');
    perform public.notify_roles(array['buyer']::public.app_role[], 'out_of_stock',
      'Reorder needed: ' || v_part.code, coalesce(v_part.description, v_part.code) || ' has run out.', '/tasks');
  elsif v_new > 0 and v_new <= greatest(v_part.threshold, 1) and v_part.qty_on_hand > greatest(v_part.threshold, 1) then
    perform public.notify_roles(array['buyer','admin']::public.app_role[], 'at_risk',
      'High risk: ' || v_part.code, 'Only ' || v_new || ' left of ' || coalesce(v_part.description, v_part.code) || '.', '/parts/' || p_part_id);
  end if;

  return v_mv;
end $$;

-- 2) Restock flow is now alerted -> ordered -> received (no SAP step).
--    Allow a storekeeper (as well as buyers/admins) to mark a task Ordered.
--    The 'registered_in_sap' branch is kept only so an old row can still be
--    advanced; the app never sends that status anymore.
create or replace function public.advance_restock_task(
  p_task_id bigint, p_status public.task_status, p_po_number text default null, p_received_qty int default null
) returns public.restock_tasks
language plpgsql security definer set search_path = public as $$
declare v_role public.app_role := public.my_role(); v_task public.restock_tasks;
begin
  select * into v_task from public.restock_tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;

  if p_status = 'registered_in_sap' and v_role not in ('storekeeper','admin') then
    raise exception 'Only the storekeeper or an admin can update this task';
  elsif p_status = 'ordered' and v_role not in ('storekeeper','buyer','admin') then
    raise exception 'Only storekeepers, buyers or admins can mark a part ordered';
  elsif p_status = 'cancelled' and v_role not in ('buyer','admin') then
    raise exception 'Only buyers or admins can cancel a task';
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

-- 3) Reordering procedure (DLMI-SP-03): drop the "Register in SAP" step.
update public.procedures
set steps = '["Every Monday open Planning > Reorder.","Review parts marked Order now and the suggested quantity.","Group parts by supplier in Combined orders to save shipping.","Raise the PO with the supplier, then mark the task Ordered and enter the PO number.","When the delivery arrives, mark the task Received."]'
where doc_no = 'DLMI-SP-03';

-- 4) Teams restock alert: drop the "register it in SAP" wording.
create or replace function public.teams_on_restock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_part public.parts;
begin
  select * into v_part from public.parts where id = new.part_id;
  begin
    perform public.post_teams('Restock needed: ' || v_part.code,
      coalesce(v_part.description, '') || ' is down to ' || new.trigger_qty || ' (bin ' || coalesce(v_part.bin, '-') || '). Please order it now.',
      '/tasks');
  exception when others then null; -- an alert must never block a stock movement
  end;
  return new;
end $$;
revoke execute on function public.teams_on_restock from public, anon, authenticated;
