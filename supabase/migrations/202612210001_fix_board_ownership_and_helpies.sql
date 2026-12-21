-- Keep household managers able to pin a post, but never let them edit its
-- content, media, author, or identity on someone else's behalf.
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
    and auth.role() <> 'service_role'
    and old.author_id <> auth.uid()
    and (new.id, new.household_id, new.author_id, new.title, new.content, new.category, new.media, new.created_at)
        is distinct from
        (old.id, old.household_id, old.author_id, old.title, old.content, old.category, old.media, old.created_at) then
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

-- The special Helpies fan-out used to omit notifications.household_id, which
-- is NOT NULL. That made the trigger abort the emergency_alerts INSERT itself.
-- Store the request details and household id so creating Helpies can succeed.
create or replace function public.queue_helpies_in_app_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notifications (id, household_id, user_id, kind, title, message, created_at)
  select
    gen_random_uuid(),
    new.household_id,
    hm.user_id,
    'alert',
    case when new.urgency = 'emergency' then 'Emergency Helpies request' else 'Helpies request' end,
    new.message,
    now()
  from public.household_members hm
  where hm.household_id = new.household_id
    and hm.user_id <> new.reporter_id;
  return new;
end;
$$;

-- Avoid also sending the generic Safety alert row; the Helpies-specific row
-- above is the in-app notice for this event. The push trigger remains active.
drop trigger if exists notify_new_emergency_alert on public.emergency_alerts;
