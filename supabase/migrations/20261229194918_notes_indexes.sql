create index notes_notebook_topic_position_idx
  on public.notes (notebook_id, topic_id, position);

create index topics_notebook_parent_position_idx
  on public.topics (notebook_id, parent_id, position);

create index note_images_note_id_idx on public.note_images (note_id);

create index notebooks_user_id_idx on public.notebooks (user_id);
create index topics_user_id_idx on public.topics (user_id);
create index notes_user_id_idx on public.notes (user_id);
create index note_images_user_id_idx on public.note_images (user_id);
