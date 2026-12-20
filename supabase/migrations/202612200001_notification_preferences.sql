-- Per-user notification delivery and sound controls.
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  board boolean not null default true,
  packages boolean not null default true,
  bills boolean not null default true,
  lost_found boolean not null default true,
  helpies boolean not null default true,
  routine_sound boolean not null default true,
  emergency_sound boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
grant select, insert, update on public.notification_preferences to authenticated;
grant select on public.notification_preferences to service_role;

drop policy if exists "Users can manage their own notification preferences" on public.notification_preferences;
create policy "Users can manage their own notification preferences"
  on public.notification_preferences for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.filter_disabled_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  preference_enabled boolean;
begin
  select case
    when new.kind in ('announcement', 'board') then preferences.board
    when new.kind in ('package', 'packages') then preferences.packages
    when new.kind in ('bill', 'bills') then preferences.bills
    when new.kind in ('lost_found', 'lost-found') then preferences.lost_found
    when new.kind in ('alert', 'helpies', 'helpies_normal') then preferences.helpies
    else true
  end
  into preference_enabled
  from public.notification_preferences preferences
  where preferences.user_id = new.user_id;

  -- No saved row means default-on. A false preference prevents the inbox row
  -- from being written at all, so realtime and push cannot leak it later.
  if found and not preference_enabled then
    return null;
  end if;
  return new;
end;
$$;

revoke all on function public.filter_disabled_notifications() from public, anon, authenticated;
drop trigger if exists notifications_filter_disabled_preferences on public.notifications;
create trigger notifications_filter_disabled_preferences
  before insert on public.notifications
  for each row execute function public.filter_disabled_notifications();
