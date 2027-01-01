-- MCLASS Programme Admin Library uploads
-- Run this complete script once in Supabase Dashboard > SQL Editor.
-- Uses the explicit multi-role public.mc_has_role() helper from officials setup.
-- The bucket is private: registered MCLASS users read through short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mclass-library-books', 'mclass-library-books', false, 52428800, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = array['application/pdf'];

create table if not exists public.library_uploaded_books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  subject text not null,
  level text not null default 'General',
  description text,
  storage_path text not null unique,
  uploaded_by text not null,
  created_at timestamptz not null default now()
);

alter table public.library_uploaded_books enable row level security;

drop policy if exists library_uploaded_books_read on public.library_uploaded_books;
create policy library_uploaded_books_read
on public.library_uploaded_books
for select to authenticated
using (true);

drop policy if exists library_uploaded_books_padmin_insert on public.library_uploaded_books;
create policy library_uploaded_books_padmin_insert
on public.library_uploaded_books
for insert to authenticated
with check (public.mc_has_role('padmin'));

drop policy if exists library_uploaded_books_padmin_delete on public.library_uploaded_books;
create policy library_uploaded_books_padmin_delete
on public.library_uploaded_books
for delete to authenticated
using (public.mc_has_role('padmin'));

grant select, insert, delete on public.library_uploaded_books to authenticated;

-- Signed URLs are generated only for authenticated MCLASS users.
drop policy if exists mclass_library_books_read on storage.objects;
create policy mclass_library_books_read
on storage.objects
for select to authenticated
using (bucket_id = 'mclass-library-books');

drop policy if exists mclass_library_books_padmin_insert on storage.objects;
create policy mclass_library_books_padmin_insert
on storage.objects
for insert to authenticated
with check (bucket_id = 'mclass-library-books' and public.mc_has_role('padmin'));

drop policy if exists mclass_library_books_padmin_delete on storage.objects;
create policy mclass_library_books_padmin_delete
on storage.objects
for delete to authenticated
using (bucket_id = 'mclass-library-books' and public.mc_has_role('padmin'));
