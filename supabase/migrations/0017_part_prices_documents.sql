-- What each part has cost (paid, quoted or listed) and the papers that belong to a part.
--   part_prices:    one row per price someone saw, from any supplier. Feeds the Price history and Suppliers tabs.
--   part_documents: manual pages, drawings, photos and certificates of one part, as an uploaded file or a web link.
-- Run once in the Supabase SQL editor, after 0015. Nothing here changes or removes existing data.

create table public.part_prices (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  supplier_id int not null references public.suppliers(id) on delete cascade,
  kind text not null check (kind in ('paid','quote','list')),
  unit_price numeric(12,2) not null check (unit_price > 0),
  qty int not null default 1 check (qty > 0),
  shipping_total numeric(12,2) check (shipping_total >= 0),   -- for the whole delivery; null when not known
  priced_on date not null default current_date,
  order_id bigint references public.purchase_orders(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index part_prices_part_idx on public.part_prices (part_id, priced_on desc);

create table public.part_documents (
  id bigserial primary key,
  part_id bigint not null references public.parts(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null check (kind in ('manual','drawing','photo','certificate','other')),
  file_path text,
  url text check (url ~* '^https?://'),
  page text,                    -- where to look inside the document, e.g. "42" or "42-45"
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(file_path, url) = 1)
);
create index part_documents_part_idx on public.part_documents (part_id, created_at desc);

-- Security: everyone signed in can read, buyers and admins can add and remove
alter table public.part_prices enable row level security;
alter table public.part_documents enable row level security;
create policy "read part prices" on public.part_prices for select to authenticated using ((select public.my_role()) is not null);
create policy "add part prices" on public.part_prices for insert to authenticated
  with check ((select public.has_role(array['buyer','admin']::public.app_role[])));
create policy "remove part prices" on public.part_prices for delete to authenticated
  using ((select public.has_role(array['buyer','admin']::public.app_role[])));
create policy "read part documents" on public.part_documents for select to authenticated using ((select public.my_role()) is not null);
create policy "add part documents" on public.part_documents for insert to authenticated
  with check ((select public.has_role(array['buyer','admin']::public.app_role[])));
create policy "remove part documents" on public.part_documents for delete to authenticated
  using ((select public.has_role(array['buyer','admin']::public.app_role[])));
grant select, insert, delete on public.part_prices, public.part_documents to authenticated;
grant usage on sequence public.part_prices_id_seq, public.part_documents_id_seq to authenticated;

-- Private bucket for the uploaded files
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('part-documents', 'part-documents', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false;
create policy "dlmi users read part documents" on storage.objects for select to authenticated
  using (bucket_id = 'part-documents' and public.my_role() is not null);
create policy "buyers upload part documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'part-documents' and public.has_role(array['buyer','admin']::public.app_role[]));
create policy "buyers delete part documents" on storage.objects for delete to authenticated
  using (bucket_id = 'part-documents' and public.has_role(array['buyer','admin']::public.app_role[]));
