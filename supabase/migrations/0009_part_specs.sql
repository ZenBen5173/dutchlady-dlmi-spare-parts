-- Derive size and standard from the description so equivalent parts can be matched.
-- e.g. "Seal, 50x72x8" -> size 50x72x8; "Bearing 6204-2RS" -> standard 6204; "Screw DIN 912 M6x20" -> standard DIN 912
create or replace function public.norm_num(x text) returns text
language sql immutable set search_path = public as $$
  select case when x is null then null
              when replace(x, ',', '.') ~ '\.' then rtrim(rtrim(replace(x, ',', '.'), '0'), '.')
              else x end
$$;

create or replace function public.derive_part_specs() returns trigger
language plpgsql set search_path = public as $$
declare d text := upper(coalesce(new.description, ''));
        m text[];
begin
  if new.size is null then
    m := regexp_match(d, '(\d+(?:[.,]\d+)?)\s*[X×/]\s*(\d+(?:[.,]\d+)?)(?:\s*[X×/]\s*(\d+(?:[.,]\d+)?))?');
    if m is not null then
      new.size := array_to_string(array_remove(array[public.norm_num(m[1]), public.norm_num(m[2]), public.norm_num(m[3])], null), 'x');
    end if;
  end if;
  if new.standard is null then
    m := regexp_match(d, '\m(DIN|ISO|JIS|ANSI)\s*-?\s*(\d{2,5})\M');
    if m is not null then
      new.standard := m[1] || ' ' || m[2];
    elsif coalesce(new.category, '') = 'Bearing' or d ~ 'BEARING' then
      m := regexp_match(d, '\m((?:6|16|NU|NJ|NUP|2|3|7|22|23|51|52|UC|UCP|UCF)\d{2,4})(?:[-\s]?(?:2RS|2Z|ZZ|RS|Z|C3))*\M');
      if m is not null then new.standard := 'Bearing ' || m[1]; end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.derive_part_specs from public, anon, authenticated;
revoke execute on function public.norm_num from anon;

drop trigger if exists parts_specs on public.parts;
create trigger parts_specs before insert or update of description, size, standard on public.parts
  for each row execute function public.derive_part_specs();

-- backfill: clear and re-derive so every size uses one format (e.g. 29.2x3) and matches compare cleanly
update public.parts set size = null, standard = null;
