-- Supplier logos, and a flag for part photos that only show the type of part.
-- Logo files live in the private "part-images" bucket under logos/, so its existing policies apply (0006).
alter table public.suppliers add column if not exists logo_path text;

-- true: the photo is of a part of the same type and size, not of this exact part number
alter table public.parts add column if not exists image_is_typical boolean not null default false;
