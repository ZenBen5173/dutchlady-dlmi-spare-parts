-- Wrap my_role() / has_role(...) in a sub-select inside every public RLS policy, so Postgres evaluates the role check
-- once per query (InitPlan) instead of once per row. Same rules, same access; dashboard views went from ~160 ms to ~12 ms.
do $$
declare
  p record;
  q text;
  c text;
  stmt text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ '(my_role|has_role)\(' or coalesce(with_check, '') ~ '(my_role|has_role)\(')
  loop
    q := p.qual;
    c := p.with_check;
    if q is not null and q !~ 'SELECT (my_role|has_role)' then
      q := regexp_replace(q, 'my_role\(\)', '( SELECT my_role())', 'g');
      q := regexp_replace(q, 'has_role\((ARRAY\[[^\]]*\])\)', '( SELECT has_role(\1))', 'g');
    end if;
    if c is not null and c !~ 'SELECT (my_role|has_role)' then
      c := regexp_replace(c, 'my_role\(\)', '( SELECT my_role())', 'g');
      c := regexp_replace(c, 'has_role\((ARRAY\[[^\]]*\])\)', '( SELECT has_role(\1))', 'g');
    end if;
    stmt := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if q is not null then stmt := stmt || format(' using (%s)', q); end if;
    if c is not null then stmt := stmt || format(' with check (%s)', c); end if;
    execute stmt;
  end loop;
end $$;
