-- Boxes (batches) for first in, first out.
-- Every delivery of a part becomes one box with its own QR label (BX-0012). Taking a part names the box it came from,
-- and the screens send people to the oldest one. The pieces in a part's boxes always add up to its stock.
-- Run once in the Supabase SQL editor. No stock number changes: what is on the shelves now becomes one box per part,
-- with no arrival date, which counts as the oldest.

create table public.part_boxes (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  received_on date,                       -- null: already here when boxes started
  qty_in int not null check (qty_in > 0),
  qty_left int not null check (qty_left >= 0),
  source text,                            -- where it came from, e.g. PO-0007
  created_at timestamptz not null default now()
);
create index part_boxes_open_idx on public.part_boxes (part_id, received_on nulls first, id) where qty_left > 0;
create index part_boxes_part_idx on public.part_boxes (part_id);

-- Which box each piece went into or came out of. qty is signed, like stock_movements.
create table public.stock_movement_boxes (
  movement_id bigint not null references public.stock_movements(id) on delete cascade,
  box_id bigint not null references public.part_boxes(id) on delete cascade,
  qty int not null,
  scanned boolean not null default false, -- the box's label was scanned, not worked out by the system
  primary key (movement_id, box_id)
);
create index stock_movement_boxes_box_idx on public.stock_movement_boxes (box_id);

-- hold the stock still while the boxes are made from it
lock table public.parts in share row exclusive mode;
insert into public.part_boxes (part_id, qty_in, qty_left, source)
select id, qty_on_hand, qty_on_hand, 'Opening stock' from public.parts where qty_on_hand > 0;

-- Keeps the boxes in step with every stock change, whichever screen it came from.
--   receive:              a new box
--   take, count down:     the scanned box first, then the oldest
--   return:               the scanned box, or the one this part was last taken from
--   count up:             the newest box
-- record_movement holds the part's row, so two people can't empty the same box at once.
create or replace function public.move_boxes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_scanned bigint := nullif(current_setting('app.box_id', true), '')::bigint;
  v_box bigint;
  v_left int;
  v_loose int;
  r record;
begin
  -- old logbook rows and demo rows never changed the stock
  if coalesce(new.is_simulated, false) or new.source = 'import' or new.qty = 0 then return new; end if;

  -- stock that is in no box (a quantity edited by hand) gets one first, so nobody is blocked at the shelf
  select new.balance_after - new.qty - coalesce(sum(qty_left), 0) into v_loose from public.part_boxes where part_id = new.part_id;
  if v_loose > 0 then
    insert into public.part_boxes (part_id, qty_in, qty_left, source) values (new.part_id, v_loose, v_loose, 'Opening stock');
  end if;

  if new.qty < 0 then
    v_left := -new.qty;
    for r in select id, qty_left from public.part_boxes
             where part_id = new.part_id and qty_left > 0
             order by (id = v_scanned) desc nulls last, received_on nulls first, id for update loop
      exit when v_left = 0;
      update public.part_boxes set qty_left = r.qty_left - least(r.qty_left, v_left) where id = r.id;
      insert into public.stock_movement_boxes (movement_id, box_id, qty, scanned)
      values (new.id, r.id, -least(r.qty_left, v_left), coalesce(r.id = v_scanned, false));
      v_left := v_left - least(r.qty_left, v_left);
    end loop;
    return new;
  end if;

  if new.type <> 'receive' then
    if v_scanned is not null then
      select id into v_box from public.part_boxes where id = v_scanned and part_id = new.part_id;
    elsif new.type = 'return' then
      select mb.box_id into v_box
        from public.stock_movement_boxes mb join public.stock_movements m on m.id = mb.movement_id
       where m.part_id = new.part_id and m.type = 'take'
       order by m.id desc, mb.box_id desc limit 1;
    end if;
    if v_box is null then
      select id into v_box from public.part_boxes where part_id = new.part_id
       order by received_on desc nulls last, id desc limit 1;
    end if;
  end if;

  if v_box is null then
    insert into public.part_boxes (part_id, received_on, qty_in, qty_left, source)
    values (new.part_id, (new.created_at at time zone 'Asia/Kuala_Lumpur')::date, new.qty, new.qty,
            coalesce(new.note, new.reason))
    returning id into v_box;
  else
    update public.part_boxes set qty_left = qty_left + new.qty where id = v_box;
  end if;
  insert into public.stock_movement_boxes (movement_id, box_id, qty, scanned)
  values (new.id, v_box, new.qty, coalesce(v_box = v_scanned, false));
  return new;
end $$;
create trigger stock_movements_boxes after insert on public.stock_movements
for each row execute function public.move_boxes();

-- A part added with stock already on the shelf starts with a box too.
create or replace function public.first_box() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.part_boxes (part_id, qty_in, qty_left, source) values (new.id, new.qty_on_hand, new.qty_on_hand, 'Opening stock');
  return new;
end $$;
create trigger parts_first_box after insert on public.parts
for each row when (new.qty_on_hand > 0) execute function public.first_box();

-- Take from the box that was scanned. If it holds too few, the rest comes from the next oldest.
create or replace function public.take_from_box(
  p_part_id bigint, p_box_id bigint, p_qty int,
  p_machine_id int default null, p_station_id int default null,
  p_reason text default null, p_note text default null
) returns public.stock_movements
language plpgsql security definer set search_path = public as $$
declare v_mv public.stock_movements;
begin
  if p_box_id is not null and not exists (
    select 1 from public.part_boxes where id = p_box_id and part_id = p_part_id and qty_left > 0
  ) then
    raise exception 'That box is empty or holds another part. Scan again.';
  end if;
  perform set_config('app.box_id', coalesce(p_box_id::text, ''), true);
  v_mv := public.record_movement(p_part_id, 'take', p_qty, p_machine_id, p_station_id, p_reason, p_note);
  perform set_config('app.box_id', '', true);
  return v_mv;
end $$;

-- Everyone signed in can read; boxes only change through stock movements.
alter table public.part_boxes enable row level security;
alter table public.stock_movement_boxes enable row level security;
create policy "read boxes" on public.part_boxes for select to authenticated using (public.my_role() is not null);
create policy "read movement boxes" on public.stock_movement_boxes for select to authenticated using (public.my_role() is not null);

revoke execute on function public.move_boxes, public.first_box from public, anon, authenticated;
revoke execute on function public.take_from_box from public, anon;
grant execute on function public.take_from_box to authenticated;
