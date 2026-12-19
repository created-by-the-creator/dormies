-- Board attachments reuse the existing private household-media bucket.
alter table public.announcements
  add column if not exists media jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.announcements'::regclass
      and conname = 'announcements_media_shape_check'
  ) then
    alter table public.announcements
      add constraint announcements_media_shape_check
      check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 5);
  end if;
end;
$$;

create or replace function public.guard_announcement_media()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  attachment jsonb;
  media_type text;
  media_mime text;
  media_size numeric;
  duration_seconds numeric;
  media_path text;
begin
  if tg_op = 'UPDATE'
    and (new.title, new.content, new.category, new.media) is distinct from
        (old.title, old.content, old.category, old.media)
    and auth.role() <> 'service_role'
    and old.author_id <> auth.uid() then
    raise exception 'Only the post author can edit Board content or media.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if auth.role() <> 'service_role' and new.author_id <> auth.uid() then
      raise exception 'A Board post must belong to its author.' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' or new.media is distinct from old.media then
    if jsonb_typeof(new.media) <> 'array' then
      raise exception 'Board media must be a list.' using errcode = '22023';
    end if;
    if jsonb_array_length(new.media) > 5 then
      raise exception 'A Board post can include up to five media files.' using errcode = '22023';
    end if;
    for attachment in select value from jsonb_array_elements(new.media)
    loop
      media_path := attachment->>'path';
      media_type := attachment->>'type';
      media_mime := attachment->>'mimeType';
      media_size := nullif(attachment->>'size', '')::numeric;
      duration_seconds := nullif(attachment->>'duration', '')::numeric;
      if media_path is null
        or split_part(media_path, '/', 1) <> new.household_id::text
        or split_part(media_path, '/', 2) <> new.author_id::text
        or media_type not in ('image', 'video')
        or (media_type = 'image' and media_mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'))
        or (media_type = 'video' and media_mime <> 'video/mp4')
        or media_size is null
        or (media_type = 'image' and media_size > 15728640)
        or (media_type = 'video' and (media_size > 104857600 or coalesce(duration_seconds, 0) > 60)) then
        raise exception 'Board media metadata is invalid or exceeds upload limits.' using errcode = '22023';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists announcements_guard_media on public.announcements;
create trigger announcements_guard_media
  before insert or update on public.announcements
  for each row execute function public.guard_announcement_media();

revoke all on function public.guard_announcement_media() from public, anon, authenticated;

-- Storage enforces these MIME and per-object size limits for both web and mobile.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'household-media',
  'household-media',
  false,
  104857600,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Household members can view household media" on storage.objects;
create policy "Household members can view household media"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'household-media'
    and exists (
      select 1 from public.household_members hm
      where hm.household_id::text = (storage.foldername(name))[1]
        and hm.user_id = auth.uid()
    )
  );

drop policy if exists "Members can upload media to their household folder" on storage.objects;
create policy "Members can upload media to their household folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'household-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.household_members hm
      where hm.household_id::text = (storage.foldername(name))[1]
        and hm.user_id = auth.uid()
    )
  );

drop policy if exists "Members can update their own household media" on storage.objects;
create policy "Members can update their own household media"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'household-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.household_members hm
      where hm.household_id::text = (storage.foldername(name))[1]
        and hm.user_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'household-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.household_members hm
      where hm.household_id::text = (storage.foldername(name))[1]
        and hm.user_id = auth.uid()
    )
  );

drop policy if exists "Members can delete their own household media" on storage.objects;
create policy "Members can delete their own household media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'household-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.household_members hm
      where hm.household_id::text = (storage.foldername(name))[1]
        and hm.user_id = auth.uid()
    )
  );
