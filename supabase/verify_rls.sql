-- run this whole file in one sql editor session after the schema exists.
-- the editor role creates two temporary test identities. all app reads and
-- writes below run as authenticated, so they exercise the app's rls policies.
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
    insert into public.note_images (id, note_id, storage_path)
      values (viewer, viewer, viewer::text || '/rls-test.jpg');
  end loop;

  -- both users now have rows. select by fixture ids without filtering by owner.
  foreach viewer in array users loop
    perform set_config('request.jwt.claim.sub', viewer::text, true);
    foreach relation_name in array array['notebooks', 'topics', 'notes', 'note_images'] loop
      execute format(
        'select count(*) filter (where id = $1), count(*) filter (where id <> $1)
         from public.%i where id = any($2)', relation_name)
        into own_rows, other_rows using viewer, users;
      if own_rows <> 1 or other_rows <> 0 then
        raise exception '%: viewer % saw % own and % other rows (expected 1 and 0)',
          relation_name, viewer, own_rows, other_rows;
      end if;
    end loop;
  end loop;
end;
$$;

select 'passed: both users saw only their own fixture in all four tables' as result;
rollback;
