-- Contact email per user, so an admin can send a reset password or a notice
-- to a real inbox. This is NOT the sign-in name (which is username@dlmi.local).
alter table public.profiles add column if not exists email text;

comment on column public.profiles.email is 'Contact email for password resets and notices; not used to sign in.';
