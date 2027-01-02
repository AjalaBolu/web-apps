begin;

alter table public.notes
  add column flow_doc jsonb,
  add column edit_revision bigint not null default 0;

create table public.note_recovery (
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  source_revision bigint not null,
  note_snapshot jsonb not null,
  page_snapshot jsonb not null,
  image_ids uuid[] not null,
  captured_at timestamptz not null default now(),
  primary key (user_id, note_id),
  foreign key (user_id, note_id)
    references public.notes (user_id, id) on delete cascade
);

alter table public.note_recovery enable row level security;
revoke all on public.note_recovery from public, anon, authenticated, service_role;
grant select, insert on public.note_recovery to authenticated;
create policy read_own_recovery on public.note_recovery for select to authenticated
  using (user_id = (select auth.uid()));
create policy capture_own_recovery on public.note_recovery for insert to authenticated
  with check (
    user_id = (select auth.uid()) and
    current_setting('notes.content_write', true) = user_id::text || '/' || note_id::text
  );

-- Preserve archived originals while their note and archive exist.
create policy retain_archived_image_metadata on public.note_images as restrictive
  for delete to authenticated using (not exists (
    select 1 from public.note_recovery r
    where (r.user_id, r.note_id) = (note_images.user_id, note_images.note_id)
      and note_images.id = any(r.image_ids)
  ));
create policy keep_archived_image_metadata on public.note_images as restrictive
  for update to authenticated using (not exists (
    select 1 from public.note_recovery r
    where (r.user_id, r.note_id) = (note_images.user_id, note_images.note_id)
      and note_images.id = any(r.image_ids)
  ));
create policy retain_archived_original on storage.objects as restrictive
  for delete to authenticated using (bucket_id <> 'note-images' or not exists (
    select 1 from public.note_recovery r
    join public.note_images i on (i.user_id, i.note_id) = (r.user_id, r.note_id)
      and i.id = any(r.image_ids)
    where r.user_id = (select auth.uid()) and i.storage_path = objects.name
  ));
create policy keep_archived_original on storage.objects as restrictive
  for update to authenticated using (bucket_id <> 'note-images' or not exists (
    select 1 from public.note_recovery r
    join public.note_images i on (i.user_id, i.note_id) = (r.user_id, r.note_id)
      and i.id = any(r.image_ids)
    where r.user_id = (select auth.uid()) and i.storage_path = objects.name
  ));

-- Callers can create legacy notes and move existing notes with the existing rls.
revoke insert, update on public.notes from authenticated;
grant insert (id, user_id, notebook_id, topic_id, title, body_raw, body_text,
  source, position, created_at, updated_at) on public.notes to authenticated;
grant update (topic_id, position, title, body_text, flow_doc, edit_revision)
  on public.notes to authenticated;
revoke update on public.note_pages from authenticated;
grant update (position, paper, doc) on public.note_pages to authenticated;

-- The original owner policies still apply. Foreign key cascades can delete children.
create policy guarded_page_insert on public.note_pages as restrictive for insert to authenticated
  with check (current_setting('notes.content_write', true) = user_id::text || '/' || note_id::text);
create policy guarded_page_update on public.note_pages as restrictive for update to authenticated
  using (current_setting('notes.content_write', true) = user_id::text || '/' || note_id::text)
  with check (current_setting('notes.content_write', true) = user_id::text || '/' || note_id::text);
create policy guarded_page_delete on public.note_pages as restrictive for delete to authenticated
  using (current_setting('notes.content_write', true) = user_id::text || '/' || note_id::text);

create function public.require_note_content_save() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_setting('notes.content_write', true) is distinct from
     old.user_id::text || '/' || old.id::text then
    raise exception 'use the guarded content save' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.require_note_content_save()
  from public, anon, authenticated, service_role;
create trigger require_note_content_save
  before update of title, body_text, flow_doc, edit_revision on public.notes
  for each row execute function public.require_note_content_save();

create function public.read_note_content(p_note_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'title', n.title, 'body_text', n.body_text, 'edit_revision', n.edit_revision::text,
    'has_flow', n.flow_doc is not null,
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'note_id', p.note_id, 'position', p.position, 'paper', p.paper, 'doc', p.doc
      ) order by p.position, p.id)
      from public.note_pages p
      where (p.user_id, p.note_id) = (n.user_id, n.id)
    ), '[]'::jsonb)
  )
  from public.notes n
  where n.id = p_note_id and n.user_id = (select auth.uid());
$$;

revoke all on function public.read_note_content(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_note_content(uuid) to authenticated;

create function public.save_note_content(
  p_note_id uuid,
  p_expected_revision text,
  p_title text,
  p_body_text text,
  p_pages jsonb,
  p_flow_doc jsonb default null,
  p_operation text default 'save'
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  current_note public.notes%rowtype;
  archived public.note_recovery%rowtype;
  page jsonb;
  section jsonb;
  placement jsonb;
  placement_mode text;
  node jsonb;
  image_id uuid;
  refs uuid[] := array[]::uuid[];
  placements uuid[] := array[]::uuid[];
  page_ids uuid[] := array[]::uuid[];
  sheet_ids uuid[] := array[]::uuid[];
  section_ids uuid[] := array[]::uuid[];
  sheet_id uuid;
  section_id uuid;
  placement_id uuid;
  ordinal integer;
  previous_scope text := coalesce(current_setting('notes.content_write', true), '');
  scope text := owner_id::text || '/' || p_note_id::text;
  projection text := p_body_text;
  next_revision bigint;
begin
  if owner_id is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into current_note from public.notes n
    where (n.user_id, n.id) = (owner_id, p_note_id) for update;
  if not found then
    raise exception 'note unavailable' using errcode = '42501';
  end if;
  if p_expected_revision is distinct from current_note.edit_revision::text then
    raise exception 'note revision conflict' using errcode = 'PT409';
  end if;

  if p_operation is null or p_operation not in ('save', 'snapshot', 'restore') then
    raise exception 'invalid content operation' using errcode = '22023';
  end if;
  if (p_operation <> 'save' or p_flow_doc is not null or current_note.flow_doc is not null)
     and current_setting('notes.flow_fixtures', true) is distinct from 'on' then
    raise exception 'flow fixture operations are disabled' using errcode = '42501';
  end if;

  if p_operation = 'snapshot' then
    if current_note.flow_doc is not null then
      raise exception 'legacy snapshot required' using errcode = '22023';
    end if;
    -- Lock existing image rows while recording every original image id.
    perform i.id from public.note_images i
      where (i.user_id, i.note_id) = (owner_id, p_note_id) order by i.id for share;
    perform set_config('notes.content_write', scope, true);
    insert into public.note_recovery (
      user_id, note_id, source_revision, note_snapshot, page_snapshot, image_ids
    ) values (
      owner_id, p_note_id, current_note.edit_revision, to_jsonb(current_note),
      coalesce((select jsonb_agg(to_jsonb(p) order by p.position, p.id)
        from public.note_pages p where (p.user_id, p.note_id) = (owner_id, p_note_id)), '[]'::jsonb),
      array(select i.id from public.note_images i
        where (i.user_id, i.note_id) = (owner_id, p_note_id) order by i.id)
    );
    perform set_config('notes.content_write', previous_scope, true);
    return current_note.edit_revision::text;
  end if;

  if p_operation = 'restore' then
    select * into archived from public.note_recovery r
      where (r.user_id, r.note_id) = (owner_id, p_note_id);
    if not found or current_note.flow_doc is null
       or current_note.edit_revision - 1 <> archived.source_revision
       or (to_jsonb(current_note) - array['title', 'body_text', 'flow_doc', 'edit_revision', 'updated_at'])
          is distinct from
          (archived.note_snapshot - array['title', 'body_text', 'flow_doc', 'edit_revision', 'updated_at']) then
      raise exception 'recovery requires manual reconciliation' using errcode = 'PT409';
    end if;
    refs := archived.image_ids;
    p_pages := archived.page_snapshot;
    p_title := archived.note_snapshot->>'title';
    projection := archived.note_snapshot->>'body_text';
    p_flow_doc := null;
  elsif (current_note.flow_doc is null) <> (p_flow_doc is null) then
    raise exception 'note format change is disabled' using errcode = '22023';
  end if;

  if jsonb_typeof(p_pages) is distinct from 'array' or p_title is null
     or (p_flow_doc is null and projection is null) then
    raise exception 'invalid note content' using errcode = '22023';
  end if;
  if p_operation <> 'restore' and jsonb_array_length(p_pages) = 0 then
    raise exception 'keep at least one page' using errcode = '22023';
  end if;

  for page in select value from jsonb_array_elements(p_pages) loop
    sheet_id := (page->>'id')::uuid;
    if sheet_id is null or sheet_id = any(page_ids)
       or jsonb_typeof(page->'position') is distinct from 'number'
       or coalesce(page->>'paper', '') not in ('lined', 'grid', 'dotted', 'blank')
       or jsonb_typeof(page->'doc') is distinct from 'object' then
      raise exception 'invalid page' using errcode = '22023';
    end if;
    page_ids := array_append(page_ids, sheet_id);

    if p_flow_doc is null then
      if jsonb_typeof(page #> '{doc,blocks}') is distinct from 'array'
         or jsonb_typeof(page #> '{doc,ink}') is distinct from 'array' then
        raise exception 'invalid legacy page' using errcode = '22023';
      end if;
      if exists (
        select 1 from jsonb_array_elements(page #> '{doc,blocks}') b(value)
        where jsonb_typeof(b.value) is distinct from 'object'
           or (b.value->>'type' = 'image' and
               jsonb_typeof(b.value->'imageId') is distinct from 'string')
           or (b.value->>'type' = 'code' and
               jsonb_typeof(b.value->'code') is distinct from 'string')
           or (b.value->>'type' = 'text' and
               b.value #>> '{content,type}' is distinct from 'doc')
      ) then
        raise exception 'invalid legacy block' using errcode = '22023';
      end if;
    else
      node := page->'doc';
      if node->'version' is distinct from '1'::jsonb
         or jsonb_typeof(node->'floatingImages') is distinct from 'array'
         or node->'ink' is distinct from '[]'::jsonb
         or node - array['version', 'sectionId', 'ordinal', 'floatingImages', 'ink'] <> '{}'::jsonb then
        raise exception 'invalid flow page metadata' using errcode = '22023';
      end if;
    end if;
  end loop;

  if p_flow_doc is not null then
    if jsonb_typeof(p_flow_doc) is distinct from 'object'
       or p_flow_doc->'version' is distinct from '1'::jsonb
       or jsonb_typeof(p_flow_doc->'sections') is distinct from 'array'
       or p_flow_doc - array['version', 'sections'] <> '{}'::jsonb then
      raise exception 'invalid flow document' using errcode = '22023';
    end if;
    for section in select value from jsonb_array_elements(p_flow_doc->'sections') loop
      section_id := (section->>'id')::uuid;
      if section_id is null or section_id = any(section_ids)
         or coalesce(section->>'boundary', '') not in ('manual', 'preserved', 'pinned')
         or jsonb_typeof(section->'sheetIds') is distinct from 'array'
         or section #>> '{content,type}' is distinct from 'doc'
         or section - array['id', 'boundary', 'sheetIds', 'content'] <> '{}'::jsonb then
        raise exception 'invalid flow section' using errcode = '22023';
      end if;
      if jsonb_array_length(section->'sheetIds') = 0 or
         (section->>'boundary' = 'pinned' and jsonb_array_length(section->'sheetIds') <> 1) then
        raise exception 'invalid section sheet count' using errcode = '22023';
      end if;
      section_ids := array_append(section_ids, section_id);

      for sheet_id, ordinal in
        select value::uuid, ordinality::integer - 1
        from jsonb_array_elements_text(section->'sheetIds') with ordinality
      loop
        if sheet_id is null or sheet_id = any(sheet_ids) or not exists (
          select 1 from jsonb_array_elements(p_pages) p(value)
          where (p.value->>'id')::uuid = sheet_id
            and (p.value #>> '{doc,sectionId}')::uuid = section_id
            and p.value #> '{doc,ordinal}' = to_jsonb(ordinal)
            and (section->>'boundary' = 'pinned' or
              p.value #> '{doc,floatingImages}' = '[]'::jsonb)
        ) then
          raise exception 'invalid section sheet reference' using errcode = '22023';
        end if;
        sheet_ids := array_append(sheet_ids, sheet_id);
      end loop;
    end loop;
    if cardinality(sheet_ids) <> cardinality(page_ids) then
      raise exception 'each page must belong to one section' using errcode = '22023';
    end if;

    -- Validate the supported fixture nodes and their parent/child relationships.
    if exists (
      with recursive nodes(value, parent) as (
        select s.value->'content', null::text
        from jsonb_array_elements(p_flow_doc->'sections') s(value)
        union all
        select c.value, n.value->>'type'
        from nodes n cross join lateral jsonb_array_elements(
          case when jsonb_typeof(n.value->'content') = 'array'
            then n.value->'content' else '[]'::jsonb end
        ) c(value)
      )
      select 1 from nodes n
      where jsonb_typeof(n.value) is distinct from 'object'
         or n.value - array['type', 'content', 'text', 'marks', 'attrs'] <> '{}'::jsonb
         or not coalesce(case
           when n.parent is null then n.value->>'type' = 'doc'
           when n.parent in ('doc', 'blockquote', 'listItem', 'taskItem') then
             n.value->>'type' in ('paragraph', 'heading', 'blockquote', 'codeBlock',
               'bulletList', 'orderedList', 'taskList', 'horizontalRule')
           when n.parent in ('bulletList', 'orderedList') then n.value->>'type' = 'listItem'
           when n.parent = 'taskList' then n.value->>'type' = 'taskItem'
           when n.parent in ('paragraph', 'heading') then
             n.value->>'type' in ('text', 'hardBreak', 'wrapImage')
           when n.parent = 'codeBlock' then n.value->>'type' = 'text'
           else false end, false)
         or (n.value ? 'content' and jsonb_typeof(n.value->'content') is distinct from 'array')
         or (n.value->>'type' in ('doc', 'blockquote', 'bulletList', 'orderedList', 'taskList')
           and (n.value->'content' is null or n.value->'content' = '[]'::jsonb))
         or (n.value->>'type' in ('listItem', 'taskItem')
           and n.value #>> '{content,0,type}' is distinct from 'paragraph')
         or (n.value->>'type' in ('text', 'hardBreak', 'wrapImage', 'horizontalRule') and n.value ? 'content')
         or ((n.value->>'type' = 'text') is distinct from (n.value ? 'text'))
         or (n.value ? 'text' and (jsonb_typeof(n.value->'text') <> 'string' or n.value->>'text' = ''))
         or (n.value ? 'attrs' and (
           jsonb_typeof(n.value->'attrs') is distinct from 'object'
           or case n.value->>'type'
             when 'wrapImage' then false
             when 'heading' then (n.value->'attrs') - 'level' <> '{}'::jsonb
               or (n.value #> '{attrs,level}' is not null and
                 n.value #> '{attrs,level}' not in ('1', '2', '3', '4', '5', '6'))
             when 'codeBlock' then (n.value->'attrs') - 'language' <> '{}'::jsonb
               or coalesce(jsonb_typeof(n.value #> '{attrs,language}'), 'null') not in ('string', 'null')
             when 'taskItem' then (n.value->'attrs') - 'checked' <> '{}'::jsonb
               or coalesce(jsonb_typeof(n.value #> '{attrs,checked}'), 'boolean') <> 'boolean'
             when 'orderedList' then (n.value->'attrs') - array['start', 'type'] <> '{}'::jsonb
               or coalesce(jsonb_typeof(n.value #> '{attrs,start}'), 'number') <> 'number'
               or coalesce(jsonb_typeof(n.value #> '{attrs,type}'), 'null') not in ('string', 'null')
             else n.value->'attrs' <> '{}'::jsonb end
         ))
         or (n.value ? 'marks' and jsonb_typeof(n.value->'marks') is distinct from 'array')
         or exists (
           select 1 from jsonb_array_elements(
             case when jsonb_typeof(n.value->'marks') = 'array'
               then n.value->'marks' else '[]'::jsonb end
           ) m(value)
           where n.value->>'type' <> 'text' or n.parent = 'codeBlock'
              or coalesce(m.value->>'type', '') not in ('bold', 'italic', 'underline', 'strike', 'code', 'textStyle')
              or m.value - array['type', 'attrs'] <> '{}'::jsonb
              or (m.value ? 'attrs' and (
                jsonb_typeof(m.value->'attrs') is distinct from 'object'
                or case m.value->>'type' when 'textStyle' then
                  (m.value->'attrs') - 'fontFamily' <> '{}'::jsonb
                  or coalesce(jsonb_typeof(m.value #> '{attrs,fontFamily}'), 'null') not in ('string', 'null')
                else m.value->'attrs' <> '{}'::jsonb end
              ))
         )
    ) then
      raise exception 'invalid flow content node' using errcode = '22023';
    end if;

    for placement, placement_mode in
      select value->'attrs', 'wrap' from jsonb_path_query(p_flow_doc,
        'strict $.** ? (@.type() == "object") ? (@.type == "wrapImage")') as w(value)
      union all
      select f.value, 'float' from jsonb_array_elements(p_pages) p(value)
      cross join lateral jsonb_array_elements(p.value #> '{doc,floatingImages}') f(value)
    loop
      placement_id := (placement->>'id')::uuid;
      if jsonb_typeof(placement) is distinct from 'object' or placement_id is null
         or placement_id = any(placements)
         or jsonb_typeof(placement->'imageId') is distinct from 'string'
         or jsonb_typeof(placement->'w') is distinct from 'number'
         or jsonb_typeof(placement->'h') is distinct from 'number'
         or (placement->>'w')::numeric <= 0 or (placement->>'h')::numeric <= 0
         or not (
           (placement_mode = 'wrap'
             and placement - array['id', 'imageId', 'w', 'h', 'align'] = '{}'::jsonb
             and coalesce(placement->>'align', '') in ('left', 'right'))
           or
           (placement_mode = 'float'
             and placement - array['id', 'imageId', 'w', 'h', 'x', 'y', 'z'] = '{}'::jsonb
             and coalesce(jsonb_typeof(placement->'x'), '') = 'number'
             and coalesce(jsonb_typeof(placement->'y'), '') = 'number'
             and coalesce(jsonb_typeof(placement->'z'), '') = 'number')
         ) then
        raise exception 'invalid image placement' using errcode = '22023';
      end if;
      placements := array_append(placements, placement_id);
    end loop;

    -- Use logical block order and literal text, including code whitespace.
    with recursive nodes(value, path) as (
      select s.value->'content', array[s.ordinality]
      from jsonb_array_elements(p_flow_doc->'sections') with ordinality s(value, ordinality)
      union all
      select c.value, n.path || c.ordinality
      from nodes n cross join lateral
        jsonb_array_elements(coalesce(n.value->'content', '[]'::jsonb))
        with ordinality c(value, ordinality)
    )
    select coalesce(string_agg(coalesce((
      select string_agg(case when c.value->>'type' = 'hardBreak' then chr(10)
        else c.value->>'text' end, '' order by c.ordinality)
      from jsonb_array_elements(coalesce(n.value->'content', '[]'::jsonb))
        with ordinality c(value, ordinality)
    ), ''), chr(10) order by n.path), '') into projection
    from nodes n where n.value->>'type' in ('paragraph', 'heading', 'codeBlock');
  end if;

  -- Scan the full payload, including nested legacy content and flow metadata.
  for node in
    select value from jsonb_path_query(
      jsonb_build_array(p_flow_doc, p_pages), 'strict $.** ? (@.type() == "object")'
    ) as objects(value)
  loop
    if node ? 'imageId' then
      image_id := (node->>'imageId')::uuid;
      if jsonb_typeof(node->'imageId') is distinct from 'string' or image_id is null then
        raise exception 'invalid image reference' using errcode = '22023';
      end if;
      refs := array_append(refs, image_id);
    end if;
  end loop;
  for image_id in select distinct r.id from unnest(refs) r(id) order by r.id loop
    perform 1 from public.note_images i
      where (i.user_id, i.note_id, i.id) = (owner_id, p_note_id, image_id) for share;
    -- The archive already prevents changes to retained rows, including row locks
    -- that require update visibility. The note lock prevents archive deletion.
    if not found and not exists (
      select 1 from public.note_recovery r
      join public.note_images i on (i.user_id, i.note_id) = (r.user_id, r.note_id)
      where (i.user_id, i.note_id, i.id) = (owner_id, p_note_id, image_id)
        and i.id = any(r.image_ids)
    ) then
      raise exception 'image unavailable for this note' using errcode = '22023';
    end if;
  end loop;

  perform set_config('notes.content_write', scope, true);
  delete from public.note_pages p where (p.user_id, p.note_id) = (owner_id, p_note_id)
    and (p_operation = 'restore' or p.id <> all(page_ids));

  if p_operation = 'restore' then
    insert into public.note_pages (id, user_id, note_id, position, paper, doc, created_at, updated_at)
      select p.id, owner_id, p_note_id, p.position, p.paper, p.doc, p.created_at, p.updated_at
      from jsonb_populate_recordset(null::public.note_pages, p_pages) p;
  else
    insert into public.note_pages (id, user_id, note_id, position, paper, doc)
      select p.id, owner_id, p_note_id, p.position, p.paper, p.doc
      from jsonb_to_recordset(p_pages) as p(id uuid, position double precision, paper text, doc jsonb)
      on conflict (id) do nothing;
    update public.note_pages stored set position = p.position, paper = p.paper, doc = p.doc
      from jsonb_to_recordset(p_pages) as p(id uuid, position double precision, paper text, doc jsonb)
      where (stored.user_id, stored.note_id, stored.id) = (owner_id, p_note_id, p.id)
        and (stored.position, stored.paper, stored.doc) is distinct from (p.position, p.paper, p.doc);
    if exists (
      select 1 from unnest(page_ids) submitted(id)
      where not exists (select 1 from public.note_pages p
        where (p.user_id, p.note_id, p.id) = (owner_id, p_note_id, submitted.id))
    ) then
      raise exception 'page unavailable for this note' using errcode = '22023';
    end if;
  end if;

  update public.notes n set title = p_title, body_text = projection, flow_doc = p_flow_doc,
    edit_revision = n.edit_revision + 1
    where (n.user_id, n.id) = (owner_id, p_note_id)
    returning n.edit_revision into next_revision;
  perform set_config('notes.content_write', previous_scope, true);
  return next_revision::text;
end;
$$;

revoke all on function public.save_note_content(uuid, text, text, text, jsonb, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.save_note_content(uuid, text, text, text, jsonb, jsonb, text)
  to authenticated;

commit;
