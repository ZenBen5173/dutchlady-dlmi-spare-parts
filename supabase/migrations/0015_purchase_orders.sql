-- Restock orders (purchase orders): one order holds many parts and moves through
--   quotation requested -> order placed -> arrived at the warehouse -> sorted onto the shelves
-- The expected delivery date is kept on the order and can change at any time while it is open.
-- Restock tasks (out-of-stock alerts and "needs restock" flags) stay as the list of parts that
-- still need ordering; when a part goes onto an order, its task is linked to that order and
-- follows it (ordered when the order is placed, received when the order arrives).
-- Run once in the Supabase SQL editor. Nothing here changes or removes existing data.

create type public.po_status as enum ('quotation','ordered','arrived','shelved','cancelled');

create table public.purchase_orders (
  id bigserial primary key,
  title text not null,
  supplier_id int references public.suppliers(id) on delete set null,
  status public.po_status not null default 'quotation',
  notes text,
  supplier_ref text,            -- the supplier's quotation or PO number
  quoted_total numeric(12,2),
  expected_on date,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  ordered_by uuid references public.profiles(id) on delete set null, ordered_at timestamptz,
  arrived_by uuid references public.profiles(id) on delete set null, arrived_at timestamptz,
  shelved_by uuid references public.profiles(id) on delete set null, shelved_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete set null, cancelled_at timestamptz
);
create index purchase_orders_status_idx on public.purchase_orders (status, created_at desc);

create table public.purchase_order_lines (
  id bigserial primary key,
  order_id bigint not null references public.purchase_orders(id) on delete cascade,
  part_id bigint not null references public.parts(id) on delete cascade,
  qty int not null check (qty > 0),
  unit_price numeric(12,2),
  received_qty int,
  unique (order_id, part_id)
);
create index purchase_order_lines_part_idx on public.purchase_order_lines (part_id);

alter table public.restock_tasks
  add column if not exists order_id bigint references public.purchase_orders(id) on delete set null;
create index if not exists restock_tasks_order_idx on public.restock_tasks (order_id);

-- "PO-0007"
create or replace function public.po_ref(p_id bigint) returns text
language sql immutable as $$ select 'PO-' || lpad(p_id::text, 4, '0') $$;

-- Raise if a part is already on another open order
create or replace function public.po_check_free(p_part_id bigint, p_order_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_other bigint; v_code text;
begin
  select l.order_id into v_other
    from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id
   where l.part_id = p_part_id and o.status in ('quotation','ordered')
     and l.order_id is distinct from p_order_id
   limit 1;
  if v_other is not null then
    select code into v_code from public.parts where id = p_part_id;
    raise exception '% is already on %', coalesce(v_code, 'This part'), public.po_ref(v_other);
  end if;
end $$;

-- Start an order by requesting a quotation. p_lines: [{"part_id": 1, "qty": 4}, ...]
create or replace function public.create_purchase_order(
  p_supplier_id int, p_lines jsonb, p_title text default null, p_notes text default null
) returns public.purchase_orders
language plpgsql security definer set search_path = public as $$
declare
  v_order public.purchase_orders;
  v_line jsonb;
  v_part public.parts;
  v_n int := 0;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_first text;
begin
  if not public.has_role(array['storekeeper','buyer','admin']::public.app_role[]) then
    raise exception 'Only storekeepers, buyers or admins can start an order';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one part to the order';
  end if;

  insert into public.purchase_orders (title, supplier_id, notes, created_by)
  values (coalesce(v_title, 'New order'), p_supplier_id, nullif(trim(coalesce(p_notes, '')), ''), auth.uid())
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_part from public.parts where id = (v_line->>'part_id')::bigint;
    if not found then raise exception 'Part not found'; end if;
    if coalesce((v_line->>'qty')::int, 0) <= 0 then
      raise exception 'Enter a quantity for %', v_part.code;
    end if;
    perform public.po_check_free(v_part.id, v_order.id);
    insert into public.purchase_order_lines (order_id, part_id, qty, unit_price)
    values (v_order.id, v_part.id, (v_line->>'qty')::int, v_part.unit_price)
    on conflict (order_id, part_id) do update set qty = excluded.qty;
    v_n := v_n + 1;
    v_first := coalesce(v_first, coalesce(v_part.description, v_part.code));
  end loop;

  -- a short description when none was typed: "Bearing 6205 and 3 more from SKF"
  if v_title is null then
    v_title := v_first || case when v_n > 1 then ' and ' || (v_n - 1) || ' more' else '' end
      || coalesce(' from ' || (select name from public.suppliers where id = p_supplier_id), '');
    update public.purchase_orders set title = v_title where id = v_order.id returning * into v_order;
  end if;

  update public.restock_tasks t set order_id = v_order.id
   where t.status in ('alerted','registered_in_sap') and t.order_id is null
     and t.part_id in (select part_id from public.purchase_order_lines where order_id = v_order.id);

  return v_order;
end $$;

-- Add, change or remove (qty 0) a part while the order is still at the quotation step
create or replace function public.set_purchase_order_line(p_order_id bigint, p_part_id bigint, p_qty int)
returns void
language plpgsql security definer set search_path = public as $$
declare v_order public.purchase_orders; v_part public.parts;
begin
  if not public.has_role(array['storekeeper','buyer','admin']::public.app_role[]) then
    raise exception 'Only storekeepers, buyers or admins can change an order';
  end if;
  select * into v_order from public.purchase_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status <> 'quotation' then
    raise exception 'Parts can only change before the order is placed';
  end if;

  if coalesce(p_qty, 0) <= 0 then
    if (select count(*) from public.purchase_order_lines where order_id = p_order_id) <= 1 then
      raise exception 'An order needs at least one part. Cancel the order instead.';
    end if;
    delete from public.purchase_order_lines where order_id = p_order_id and part_id = p_part_id;
    update public.restock_tasks set order_id = null where order_id = p_order_id and part_id = p_part_id;
    return;
  end if;

  select * into v_part from public.parts where id = p_part_id;
  if not found then raise exception 'Part not found'; end if;
  perform public.po_check_free(p_part_id, p_order_id);
  insert into public.purchase_order_lines (order_id, part_id, qty, unit_price)
  values (p_order_id, p_part_id, p_qty, v_part.unit_price)
  on conflict (order_id, part_id) do update set qty = excluded.qty;
  update public.restock_tasks set order_id = p_order_id
   where part_id = p_part_id and order_id is null and status in ('alerted','registered_in_sap');
end $$;

-- Edit the order's details (description, supplier, supplier ref, expected date, total, notes)
create or replace function public.update_purchase_order(
  p_order_id bigint, p_title text, p_supplier_id int, p_supplier_ref text,
  p_expected_on date, p_quoted_total numeric, p_notes text
) returns public.purchase_orders
language plpgsql security definer set search_path = public as $$
declare v_order public.purchase_orders;
begin
  if not public.has_role(array['storekeeper','buyer','admin']::public.app_role[]) then
    raise exception 'Only storekeepers, buyers or admins can change an order';
  end if;
  if nullif(trim(coalesce(p_title, '')), '') is null then raise exception 'Give the order a short description'; end if;
  update public.purchase_orders set
    title = trim(p_title),
    supplier_id = p_supplier_id,
    supplier_ref = nullif(trim(coalesce(p_supplier_ref, '')), ''),
    expected_on = p_expected_on,
    quoted_total = p_quoted_total,
    notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_order_id returning * into v_order;
  if not found then raise exception 'Order not found'; end if;
  return v_order;
end $$;

-- Move an order to its next step.
--   ordered:   from quotation. Optional supplier ref, expected date and quoted total.
--   arrived:   from ordered. p_received: [{"line_id": 1, "qty": 4}, ...]; a line left out arrives in full.
--              The arrived quantities are added to stock here.
--   shelved:   from arrived. The parts have been sorted onto their shelves.
--   cancelled: from quotation or ordered (buyers and admins). Its parts go back to "waiting to order".
create or replace function public.advance_purchase_order(
  p_order_id bigint, p_status public.po_status,
  p_supplier_ref text default null, p_expected_on date default null,
  p_quoted_total numeric default null, p_received jsonb default null
) returns public.purchase_orders
language plpgsql security definer set search_path = public as $$
declare
  v_order public.purchase_orders;
  v_ref text;
  r record;
  v_qty int;
  v_any boolean := false;
begin
  if not public.has_role(array['storekeeper','buyer','admin']::public.app_role[]) then
    raise exception 'Only storekeepers, buyers or admins can update an order';
  end if;
  select * into v_order from public.purchase_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  v_ref := public.po_ref(v_order.id);

  if p_status = 'ordered' and v_order.status = 'quotation' then
    update public.purchase_orders set status = 'ordered', ordered_by = auth.uid(), ordered_at = now(),
      supplier_ref = coalesce(nullif(trim(coalesce(p_supplier_ref, '')), ''), supplier_ref),
      expected_on = coalesce(p_expected_on, expected_on),
      quoted_total = coalesce(p_quoted_total, quoted_total)
    where id = p_order_id returning * into v_order;
    update public.restock_tasks set status = 'ordered', ordered_by = auth.uid(), ordered_at = now(), po_number = v_ref
     where order_id = p_order_id and status in ('alerted','registered_in_sap');

  elsif p_status = 'arrived' and v_order.status = 'ordered' then
    for r in select l.*, p.code from public.purchase_order_lines l join public.parts p on p.id = l.part_id
             where l.order_id = p_order_id order by l.id loop
      v_qty := r.qty;
      if p_received is not null then
        select coalesce((e->>'qty')::int, r.qty) into v_qty
          from jsonb_array_elements(p_received) e where (e->>'line_id')::bigint = r.id;
        v_qty := coalesce(v_qty, r.qty);
      end if;
      if v_qty < 0 then raise exception 'Arrived quantity for % cannot be negative', r.code; end if;
      update public.purchase_order_lines set received_qty = v_qty where id = r.id;
      if v_qty > 0 then
        v_any := true;
        perform public.record_movement(r.part_id, 'receive', v_qty, null, null, 'Restock arrived', v_ref);
      end if;
      update public.restock_tasks set status = 'received', received_by = auth.uid(), received_at = now(),
             received_qty = v_qty, po_number = v_ref
       where order_id = p_order_id and part_id = r.part_id and status in ('alerted','registered_in_sap','ordered');
    end loop;
    if not v_any then raise exception 'Nothing arrived. Enter at least one quantity.'; end if;
    update public.purchase_orders set status = 'arrived', arrived_by = auth.uid(), arrived_at = now()
     where id = p_order_id returning * into v_order;
    perform public.notify_roles(array['storekeeper']::public.app_role[], 'task',
      'GRN-' || lpad(p_order_id::text, 4, '0') || ': goods received', 'Sort ' || v_order.title || ' onto the shelves.', '/purchasing/orders/' || p_order_id);

  elsif p_status = 'shelved' and v_order.status = 'arrived' then
    update public.purchase_orders set status = 'shelved', shelved_by = auth.uid(), shelved_at = now()
     where id = p_order_id returning * into v_order;

  elsif p_status = 'cancelled' and v_order.status in ('quotation','ordered') then
    if not public.has_role(array['buyer','admin']::public.app_role[]) then
      raise exception 'Only buyers or admins can cancel an order';
    end if;
    update public.purchase_orders set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now()
     where id = p_order_id returning * into v_order;
    update public.restock_tasks set status = 'alerted', order_id = null,
           ordered_by = null, ordered_at = null, po_number = null
     where order_id = p_order_id and status in ('alerted','registered_in_sap','ordered');

  else
    raise exception '% cannot go from % to %', v_ref, v_order.status, p_status;
  end if;
  return v_order;
end $$;

-- Security: everyone signed in can read orders; changes only go through the functions above
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_lines enable row level security;
create policy "read orders" on public.purchase_orders for select to authenticated using (public.my_role() is not null);
create policy "read order lines" on public.purchase_order_lines for select to authenticated using (public.my_role() is not null);

revoke execute on function public.po_check_free, public.create_purchase_order, public.set_purchase_order_line,
  public.update_purchase_order, public.advance_purchase_order from anon, public;
grant execute on function public.create_purchase_order, public.set_purchase_order_line,
  public.update_purchase_order, public.advance_purchase_order, public.po_ref to authenticated;

alter publication supabase_realtime add table public.purchase_orders, public.purchase_order_lines;
