-- What the home page calls a person ("Good morning, Ben"). Optional: without one the first name is used.
alter table public.profiles add column if not exists nickname text;

comment on column public.profiles.nickname is 'Short name used in greetings; falls back to the first word of full_name.';
