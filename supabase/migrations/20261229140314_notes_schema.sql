create table public.notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

-- include ownership and notebook in references to keep related rows together.
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  notebook_id uuid not null,
  parent_id uuid,
  title text not null,
  position double precision not null,
  created_at timestamptz not null default now(),
  unique (user_id, notebook_id, id),
  foreign key (user_id, notebook_id) references public.notebooks (user_id, id) on delete cascade,
  foreign key (user_id, notebook_id, parent_id) references public.topics (user_id, notebook_id, id)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  notebook_id uuid not null,
  topic_id uuid,
  title text not null,
  body_raw text not null default '',
  body_text text not null default '',
  source text not null default 'typed' check (source in ('typed', 'handwritten')),
  position double precision not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, notebook_id) references public.notebooks (user_id, id) on delete cascade,
  foreign key (user_id, notebook_id, topic_id) references public.topics (user_id, notebook_id, id) on delete set null (topic_id)
);

create function public.touch_note() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger touch_note before update on public.notes for each row execute function public.touch_note();

create table public.note_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  storage_path text not null check (split_part(storage_path, '/', 1) = user_id::text),
  kind text not null default 'original' check (kind in ('original', 'processed')),
  created_at timestamptz not null default now(),
  foreign key (user_id, note_id) references public.notes (user_id, id) on delete cascade
);

alter table public.notebooks enable row level security;
revoke all on public.notebooks from public, anon, authenticated;
grant select, insert, update, delete on public.notebooks to authenticated;
create policy own_rows on public.notebooks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.topics enable row level security;
revoke all on public.topics from public, anon, authenticated;
grant select, insert, update, delete on public.topics to authenticated;
create policy own_rows on public.topics for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.notes enable row level security;
revoke all on public.notes from public, anon, authenticated;
grant select, insert, update, delete on public.notes to authenticated;
create policy own_rows on public.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.note_images enable row level security;
revoke all on public.note_images from public, anon, authenticated;
grant select, insert, update, delete on public.note_images to authenticated;
create policy own_rows on public.note_images for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public) values ('note-images', 'note-images', false);
create policy own_note_images on storage.objects for all to authenticated
  using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
