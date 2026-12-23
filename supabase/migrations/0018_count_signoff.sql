-- Stock count: second counts, reasons and sign-off by a second person. Needs 0012.
-- 1. A number far from the system must be counted again, and explained if it is still far off.
-- 2. The counter sends the finished count for sign-off, and nothing more can be typed.
-- 3. Someone who typed none of the numbers signs it off (stock changes) or sends it back.

alter table public.stock_counts add column if not exists submitted_at timestamptz;
alter table public.stock_counts add column if not exists submitted_by uuid references public.profiles(id);
-- why the count was sent back, shown to the counter until it is sent again
alter table public.stock_counts add column if not exists return_note text;

-- the quantity was unknown when the count started, so there is nothing to compare the number with
alter table public.stock_count_lines add column if not exists system_unknown boolean not null default false;
-- the number before the part was counted again
alter table public.stock_count_lines add column if not exists first_qty int;
alter table public.stock_count_lines add column if not exists recounted_at timestamptz;
alter table public.stock_count_lines add column if not exists reason text;

-- Every number typed, kept for the audit trail. It also decides who may not sign the count off.
create table if not exists public.stock_count_entries (
  id bigserial primary key,
  line_id bigint not null references public.stock_count_lines(id) on delete cascade,
  qty int not null,
  is_recount boolean not null default false,
  entered_by uuid not null references public.profiles(id),
  entered_at timestamptz not null default now()
);
create index if not exists stock_count_entries_line_idx on public.stock_count_entries (line_id);
alter table public.stock_count_entries enable row level security;
drop policy if exists "read count entries" on public.stock_count_entries;
create policy "read count entries" on public.stock_count_entries for select to authenticated using (public.my_role() is not null);

-- Counts are only made and changed through the functions below.
drop policy if exists "store counts insert" on public.stock_counts;

-- Far off: 2 or more pieces and at least 5% of the system number, or RM 500 or more in value.
-- src/lib/counts.ts (BIG_DIFF) has the same limits for the screens. Change both together.
create or replace function public.count_is_big(p_system int, p_counted int, p_price numeric, p_unknown boolean) returns boolean
language sql immutable set search_path = public as $$
  select not coalesce(p_unknown, false) and p_counted is not null and (
    (abs(p_counted - p_system) >= 2 and abs(p_counted - p_system) * 100 >= 5 * p_system)
    or abs(p_counted - p_system) * coalesce(p_price, 0) >= 500
  )
$$;

-- Same as 0012, plus it notes which quantities were unknown.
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
  -- hold the parts, so no take can slip in between reading the stock and locking it
  perform 1 from public.parts where id = any(p_part_ids) order by id for update;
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

  insert into public.stock_count_lines (count_id, part_id, system_qty, system_unknown, counted_qty)
  select v_id, p.id, p.qty_on_hand, p.qty_unknown, null
  from public.parts p where p.id = any(p_part_ids)
  on conflict do nothing;

  return v_id;
end $$;

-- The line, locked, if numbers can still be typed into its count.
create or replace function public.open_count_line(p_line_id bigint) returns public.stock_count_lines
language plpgsql security definer set search_path = public as $$
declare
  v_line public.stock_count_lines;
  v_count public.stock_counts;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can count stock';
  end if;
  select c.* into v_count from public.stock_counts c join public.stock_count_lines l on l.count_id = c.id
   where l.id = p_line_id for share of c;
  if not found or v_count.status <> 'open' then raise exception 'This count is closed'; end if;
  if v_count.submitted_at is not null then
    raise exception 'This count is waiting for sign-off. Send it back first to change a number.';
  end if;
  select * into v_line from public.stock_count_lines where id = p_line_id for update;
  return v_line;
end $$;

-- Save a first number (null clears it). Typing a new first number drops any second count and reason.
create or replace function public.set_count_line(p_line_id bigint, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.open_count_line(p_line_id);
  if p_qty is not null and p_qty < 0 then raise exception 'A count can''t be below 0'; end if;
  update public.stock_count_lines
     set counted_qty = p_qty,
         counted_at = case when p_qty is null then null else now() end,
         counted_by = case when p_qty is null then null else auth.uid() end,
         first_qty = null, recounted_at = null, reason = null
   where id = p_line_id;
  if p_qty is not null then
    insert into public.stock_count_entries (line_id, qty, entered_by) values (p_line_id, p_qty, auth.uid());
  end if;
end $$;

-- Save a second count. The first number is kept beside it.
create or replace function public.recount_count_line(p_line_id bigint, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
declare v_line public.stock_count_lines;
begin
  v_line := public.open_count_line(p_line_id);
  if v_line.counted_qty is null then raise exception 'Count this part once before counting it again'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'A count can''t be below 0'; end if;
  update public.stock_count_lines
     set first_qty = coalesce(first_qty, counted_qty),
         counted_qty = p_qty,
         counted_at = now(), counted_by = auth.uid(),
         recounted_at = now(), reason = null
   where id = p_line_id;
  insert into public.stock_count_entries (line_id, qty, is_recount, entered_by) values (p_line_id, p_qty, true, auth.uid());
end $$;

-- Why the number is different.
create or replace function public.set_count_reason(p_line_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.open_count_line(p_line_id);
  update public.stock_count_lines set reason = left(nullif(trim(p_reason), ''), 200) where id = p_line_id;
end $$;

-- The counter is done: check it is complete, close it for typing and tell the people who can sign it off.
create or replace function public.submit_stock_count(p_count_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_count public.stock_counts;
  v_left int;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can send a count for sign-off';
  end if;
  select * into v_count from public.stock_counts where id = p_count_id for update;
  if not found then raise exception 'Count not found'; end if;
  if v_count.status <> 'open' then raise exception 'This count is already closed'; end if;
  if v_count.submitted_at is not null then raise exception 'This count is already waiting for sign-off'; end if;

  select count(*) into v_left from public.stock_count_lines where count_id = p_count_id and counted_qty is null;
  if v_left > 0 then raise exception '% part(s) are not counted yet', v_left; end if;

  select count(*) into v_left
  from public.stock_count_lines l join public.parts p on p.id = l.part_id
  where l.count_id = p_count_id
    and public.count_is_big(l.system_qty, l.counted_qty, p.unit_price, l.system_unknown)
    and (l.recounted_at is null or l.reason is null);
  if v_left > 0 then raise exception '% part(s) with a big difference need a second count and a reason', v_left; end if;

  update public.stock_counts set submitted_at = now(), submitted_by = auth.uid(), return_note = null where id = p_count_id;

  insert into public.notifications (user_id, kind, title, body, link)
  select pr.id, 'task', 'Stock count to sign off', coalesce(v_count.name, 'Count #' || p_count_id), '/count/' || p_count_id
  from public.profiles pr
  where pr.active and pr.role in ('storekeeper', 'admin') and pr.id <> auth.uid()
    and not public.typed_in_count(p_count_id, pr.id);
end $$;

-- Did this person type any number in the count?
create or replace function public.typed_in_count(p_count_id bigint, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stock_count_lines l
    left join public.stock_count_entries e on e.line_id = l.id
    where l.count_id = p_count_id and (e.entered_by = p_user or l.counted_by = p_user)
  )
$$;

-- For the screens: did I count in this one? Then I can't sign it off.
create or replace function public.i_counted_in(p_count_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.typed_in_count(p_count_id, auth.uid())
$$;

-- Send a count back to the counter, who can then change numbers again.
create or replace function public.return_stock_count(p_count_id bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_count public.stock_counts;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can send a count back';
  end if;
  select * into v_count from public.stock_counts where id = p_count_id for update;
  if not found then raise exception 'Count not found'; end if;
  if v_count.status <> 'open' or v_count.submitted_at is null then raise exception 'This count is not waiting for sign-off'; end if;
  update public.stock_counts
     set submitted_at = null, submitted_by = null, return_note = left(nullif(trim(p_note), ''), 300)
   where id = p_count_id;
  if v_count.submitted_by is distinct from auth.uid() then
    insert into public.notifications (user_id, kind, title, body, link)
    values (v_count.submitted_by, 'task', 'Stock count sent back',
      coalesce(nullif(trim(p_note), ''), coalesce(v_count.name, 'Count #' || p_count_id)), '/count/' || p_count_id);
  end if;
end $$;

-- Sign off: only a sent count, and never by someone who counted in it. Differences become count adjustments.
create or replace function public.post_stock_count(p_count_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
  v_count public.stock_counts;
begin
  if not public.has_role(array['storekeeper','admin']::public.app_role[]) then
    raise exception 'Only storekeepers can sign off a stock count';
  end if;
  select * into v_count from public.stock_counts where id = p_count_id for update;
  if not found then raise exception 'Count not found'; end if;
  if v_count.status <> 'open' then raise exception 'This count is already closed'; end if;
  if v_count.submitted_at is null then raise exception 'This count has not been sent for sign-off yet'; end if;
  if public.typed_in_count(p_count_id, auth.uid()) then
    raise exception 'You counted in this count, so someone else has to sign it off';
  end if;

  perform set_config('app.posting_count', '1', true);
  for r in select l.*, p.qty_on_hand, p.qty_unknown from public.stock_count_lines l join public.parts p on p.id = l.part_id
           where l.count_id = p_count_id order by l.part_id loop
    if r.counted_qty <> r.qty_on_hand then
      perform public.record_movement(r.part_id, 'count_adjust', r.counted_qty - r.qty_on_hand,
        null, null, r.reason, 'Stock count #' || p_count_id);
      n := n + 1;
    elsif r.qty_unknown then
      update public.parts set qty_unknown = false where id = r.part_id;
    end if;
  end loop;
  perform set_config('app.posting_count', '', true);
  update public.stock_counts set status = 'posted', posted_at = now(), signed_off_by = auth.uid() where id = p_count_id;
  return n;
end $$;

-- As in 0012, and a count adjustment can now only come from a signed-off count.
create or replace function public.guard_counting() returns trigger
language plpgsql set search_path = public as $$
declare v_count bigint;
begin
  if coalesce(new.is_simulated, false) then return new; end if;
  if new.type in ('take', 'return', 'receive') then
    v_count := public.part_count_lock(new.part_id);
    if v_count is not null then
      raise exception 'This part is being counted (count #%). Try again after the count is signed off.', v_count;
    end if;
  elsif new.type = 'count_adjust' and coalesce(current_setting('app.posting_count', true), '') <> '1' then
    raise exception 'Stock is only adjusted by signing off a stock count';
  end if;
  return new;
end $$;

revoke execute on function public.open_count_line, public.typed_in_count from anon, authenticated, public;
revoke execute on function public.count_is_big, public.start_stock_count, public.set_count_line, public.recount_count_line,
  public.set_count_reason, public.i_counted_in, public.submit_stock_count, public.return_stock_count, public.post_stock_count from anon, public;
grant execute on function public.count_is_big, public.start_stock_count, public.set_count_line, public.recount_count_line,
  public.set_count_reason, public.i_counted_in, public.submit_stock_count, public.return_stock_count, public.post_stock_count to authenticated;
