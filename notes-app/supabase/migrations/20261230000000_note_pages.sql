create table public.note_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  position double precision not null,
  paper text not null default 'lined' check (paper in ('lined', 'grid', 'dotted', 'blank')),
  doc jsonb not null default '{"blocks":[],"ink":[]}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, note_id) references public.notes (user_id, id) on delete cascade
);

create index note_pages_note_position on public.note_pages (note_id, position);
create trigger touch_page before update on public.note_pages
  for each row execute function public.touch_note();

alter table public.note_pages enable row level security;
revoke all on public.note_pages from public, anon, authenticated;
grant select, insert, update, delete on public.note_pages to authenticated;
create policy own_rows on public.note_pages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
