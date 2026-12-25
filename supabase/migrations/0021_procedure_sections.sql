-- The sections of a formal procedure that were not kept yet. Not applied to the live database so far: the app works on
-- its demo copy, and it treats a missing column as an empty section.
alter table public.procedures
  add column if not exists scope text,
  add column if not exists roles text,   -- one per line, "Who: what they do"
  add column if not exists records text;
