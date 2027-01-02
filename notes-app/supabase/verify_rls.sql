-- run this whole file in one sql editor session after the schema exists.
-- the editor role creates two temporary test identities. checks below run as authenticated
-- or anon, the same database roles used by app requests.
begin;

select set_config('rls_test.user_a', gen_random_uuid()::text, true),
       set_config('rls_test.user_b', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('rls_test.user_a')::uuid),
       (current_setting('rls_test.user_b')::uuid);

set local role authenticated;
set local row_security = on;

do $$
declare
  users uuid[] := array[current_setting('rls_test.user_a')::uuid,
                        current_setting('rls_test.user_b')::uuid];
  viewer uuid;
  relation_name text;
  own_rows integer;
  other_rows integer;
begin
  -- reuse each test user's uuid as its fixture id in each separate table.
  foreach viewer in array users loop
    perform set_config('request.jwt.claim.sub', viewer::text, true);
    if auth.uid() is distinct from viewer then
      raise exception 'test identity was not set';
    end if;
    insert into public.notebooks (id, title) values (viewer, 'rls test');
    insert into public.topics (id, notebook_id, title, position)
      values (viewer, viewer, 'rls test', 1);
    insert into public.notes (id, notebook_id, topic_id, title, position)
      values (viewer, viewer, viewer, 'rls test', 1);
    if to_regprocedure('public.save_note_content(uuid,text,text,text,jsonb,jsonb,text)') is null then
      insert into public.note_pages (id, note_id, position) values (viewer, viewer, 1);
    else
      perform public.save_note_content(viewer, '0', 'rls test', '', jsonb_build_array(
        jsonb_build_object('id', viewer, 'position', 1, 'paper', 'lined',
          'doc', '{"blocks":[],"ink":[]}'::jsonb)
      ));
    end if;
    insert into public.note_images (id, note_id, storage_path)
      values (viewer, viewer, viewer::text || '/rls-test.jpg');
  end loop;

  -- both users now have rows. select by fixture ids without filtering by owner.
  foreach viewer in array users loop
    perform set_config('request.jwt.claim.sub', viewer::text, true);
    for relation_name, own_rows, other_rows in
      select t.name, count(*) filter (where fixture.id = viewer),
             count(*) filter (where fixture.id <> viewer)
      from (values ('notebooks'), ('topics'), ('notes'), ('note_images'), ('note_pages')) as t(name)
      left join (
        select 'notebooks' as table_name, id from public.notebooks where id = any(users)
        union all select 'topics', id from public.topics where id = any(users)
        union all select 'notes', id from public.notes where id = any(users)
        union all select 'note_pages', id from public.note_pages where id = any(users)
        union all select 'note_images', id from public.note_images where id = any(users)
      ) as fixture on fixture.table_name = t.name
      group by t.name
    loop
      if own_rows <> 1 or other_rows <> 0 then
        raise exception '%: viewer % saw % own and % other rows (expected 1 and 0)',
          relation_name, viewer, own_rows, other_rows;
      end if;
    end loop;
  end loop;
end;
$$;

-- user a tries to write as user b. use valid foreign keys and fresh primary
-- keys so unrelated constraint errors cannot count as a policy denial.
do $$
declare
  attacker uuid := current_setting('rls_test.user_a')::uuid;
  victim uuid := current_setting('rls_test.user_b')::uuid;
  relation_name text;
  affected integer;
  update_column text;
begin
  perform set_config('request.jwt.claim.sub', attacker::text, true);
  foreach relation_name in array array['notebooks', 'topics', 'notes', 'note_images', 'note_pages'] loop
    begin
      case relation_name
        when 'notebooks' then
          insert into public.notebooks (user_id, title) values (victim, 'forged');
        when 'topics' then
          insert into public.topics (user_id, notebook_id, title, position)
            values (victim, victim, 'forged', 2);
        when 'notes' then
          insert into public.notes (user_id, notebook_id, title, position)
            values (victim, victim, 'forged', 2);
        when 'note_pages' then
          insert into public.note_pages (user_id, note_id, position) values (victim, victim, 2);
        when 'note_images' then
          insert into public.note_images (user_id, note_id, storage_path)
            values (victim, victim, victim::text || '/forged.jpg');
      end case;
      raise exception '% allowed a cross-user insert', relation_name;
    exception when insufficient_privilege then
      null;
    end;

    -- an invisible row must match neither an update nor a delete.
    update_column := case relation_name
      when 'notes' then 'position' when 'note_pages' then 'position'
      when 'note_images' then 'kind' else 'title' end;
    execute format('update public.%I set %I = %I where id = $1',
      relation_name, update_column, update_column) using victim;
    get diagnostics affected = row_count;
    if affected <> 0 then
      raise exception '% allowed a cross-user update', relation_name;
    end if;
    execute 'delete from public.' || quote_ident(relation_name) || ' where id = $1' using victim;
    get diagnostics affected = row_count;
    if affected <> 0 then
      raise exception '% allowed a cross-user delete', relation_name;
    end if;
  end loop;

  begin
    -- Isolate the composite FK from the page write-path policy in this fixture.
    perform set_config('notes.content_write', attacker::text || '/' || victim::text, true);
    insert into public.note_pages (user_id, note_id, position) values (attacker, victim, 2);
    raise exception 'allowed a page in another user''s note';
  exception when foreign_key_violation then
    null;
  end;

  -- the row passes the ownership policy, but the composite foreign key
  -- must reject user b's notebook even though that notebook exists.
  begin
    insert into public.notes (user_id, notebook_id, title, position)
      values (attacker, victim, 'wrong notebook', 2);
    raise exception 'allowed a note in another user''s notebook';
  exception when foreign_key_violation then
    null;
  end;
end;
$$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);

do $$
declare
  relation_name text;
  operation text;
begin
  if auth.uid() is not null then
    raise exception 'anon still has a user identity';
  end if;
  foreach relation_name in array array['notebooks', 'topics', 'notes', 'note_images', 'note_pages'] loop
    foreach operation in array array['select', 'insert', 'update', 'delete'] loop
      if has_table_privilege(current_user, 'public.' || relation_name, operation) then
        raise exception 'anon has % on %', operation, relation_name;
      end if;
    end loop;
    begin
      execute 'select 1 from public.' || quote_ident(relation_name) || ' limit 1';
      raise exception 'anon could query %', relation_name;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end;
$$;

select 'passed: two-user reads, cross-user writes, page and notebook ownership, and anon access' as result;
rollback;
