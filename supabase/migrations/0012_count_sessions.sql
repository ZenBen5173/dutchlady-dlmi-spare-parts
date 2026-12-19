-- Stock count sessions.
-- A storekeeper starts a count on a batch of parts. While the count is open those parts are locked: no take, return
-- or receive can touch them. Counts are typed into the session as the storekeeper walks the shelves, and stock only
-- changes when the count is signed off. A count can also be cancelled, which unlocks the parts and changes nothing.

alter table public.stock_counts add column if not exists name text;
alter table public.stock_counts add column if not exists signed_off_by uuid references public.profiles(id);
alter table public.stock_counts add column if not exists cancelled_at timestamptz;
-- status: open | posted | cancelled
alter table public.stock_counts drop constraint if exists stock_counts_status_check;
alter table public.stock_counts add constraint stock_counts_status_check check (status in ('open', 'posted', 'cancelled'));

-- a line starts empty and is filled in as the part is counted
alter table public.stock_count_lines alter column counted_qty drop not null;
alter table public.stock_count_lines add column if not exists counted_at timestamptz;
alter table public.stock_count_lines add column if not exists counted_by uuid references public.profiles(id);

create index if not exists stock_counts_open_idx on public.stock_counts (id) where status = 'open';

-- The open count a part is locked by, or null.
create or replace function public.part_count_lock(p_part_id bigint) returns bigint
language sql stable security definer set search_path = public as $$
  select c.id from public.stock_count_lines l join public.stock_counts c on c.id = l.count_id
  where l.part_id = p_part_id and c.status = 'open' limit 1
$$;

-- Lock: block every movement but the count's own adjustment while the part is in an open count.
create or replace function public.guard_counting() returns trigger
language plpgsql set search_path = public as $$
declare v_count bigint;
begin
  if new.type in ('take', 'return', 'receive') and not coalesce(new.is_simulated, false) then
    v_count := public.part_count_lock(new.part_id);
    if v_count is not null then
      raise exception 'This part is being counted (count #%). Try again after the count is signed off.', v_count;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists stock_movements_guard_counting on public.stock_movements;
create trigger stock_movements_guard_counting before insert on public.stock_movements
for each row execute function public.guard_counting();

-- Start a count on a batch of parts. The system quantity is noted now, and the parts lock at once.
create or replace function public.start_stock_count(p_name text, p_part_ids bigint[]) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_busy text;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can start a stock count';
  end if;
  if p_part_ids is null or cardinality(p_part_ids) = 0 then
    raise exception 'Pick at least one part to count';
  end if;
  -- the same part can't be in two open counts
  select string_agg(distinct p.code, ', ') into v_busy
  from public.stock_count_lines l
  join public.stock_counts c on c.id = l.count_id and c.status = 'open'
  join public.parts p on p.id = l.part_id
  where l.part_id = any(p_part_ids);
  if v_busy is not null then
    raise exception 'Already in another open count: %', v_busy;
  end if;

  insert into public.stock_counts (name, counted_by, status)
  values (nullif(trim(p_name), ''), auth.uid(), 'open')
  returning id into v_id;

  insert into public.stock_count_lines (count_id, part_id, system_qty, counted_qty)
  select v_id, p.id, p.qty_on_hand, null
  from public.parts p where p.id = any(p_part_ids)
  on conflict do nothing;

  return v_id;
end $$;

-- Save one counted number (null clears it). Only while the count is open.
create or replace function public.set_count_line(p_line_id bigint, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can count stock';
  end if;
  if p_qty is not null and p_qty < 0 then raise exception 'A count can''t be below 0'; end if;
  update public.stock_count_lines l
     set counted_qty = p_qty,
         counted_at = case when p_qty is null then null else now() end,
         counted_by = case when p_qty is null then null else auth.uid() end
    from public.stock_counts c
   where l.id = p_line_id and c.id = l.count_id and c.status = 'open';
  if not found then raise exception 'This count is closed'; end if;
end $$;

-- Sign off: every part must be counted. Differences become count adjustments, then the parts unlock.
create or replace function public.post_stock_count(p_count_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
  v_left int;
  v_status text;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can sign off a stock count';
  end if;
  select status into v_status from public.stock_counts where id = p_count_id for update;
  if not found then raise exception 'Count not found'; end if;
  if v_status <> 'open' then raise exception 'This count is already closed'; end if;
  select count(*) into v_left from public.stock_count_lines where count_id = p_count_id and counted_qty is null;
  if v_left > 0 then raise exception '% part(s) are not counted yet', v_left; end if;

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
  update public.stock_counts set status = 'posted', posted_at = now(), signed_off_by = auth.uid() where id = p_count_id;
  return n;
end $$;

-- Cancel: unlock the parts and change nothing.
create or replace function public.cancel_stock_count(p_count_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can cancel a stock count';
  end if;
  update public.stock_counts set status = 'cancelled', cancelled_at = now() where id = p_count_id and status = 'open';
  if not found then raise exception 'This count is already closed'; end if;
end $$;

-- lines only change through the functions above now
drop policy if exists "store count lines" on public.stock_count_lines;

revoke execute on function public.part_count_lock, public.start_stock_count, public.set_count_line,
  public.post_stock_count, public.cancel_stock_count from anon, public;
grant execute on function public.part_count_lock, public.start_stock_count, public.set_count_line,
  public.post_stock_count, public.cancel_stock_count to authenticated;

-- live progress when two people count, and the lock badge on other screens
alter publication supabase_realtime add table public.stock_counts, public.stock_count_lines;
