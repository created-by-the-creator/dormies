-- Preserve existing SOS records as emergency while supporting normal requests.
alter table public.emergency_alerts
  add column if not exists urgency text not null default 'emergency';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.emergency_alerts'::regclass
      and conname = 'emergency_alerts_urgency_check'
  ) then
    alter table public.emergency_alerts
      add constraint emergency_alerts_urgency_check
      check (urgency in ('normal', 'emergency'));
  end if;
end;
$$;

-- In-app Helpies notices are persisted once per household member. The push
-- sender intentionally skips kind='alert'; emergency_alerts already fans out
-- one priority-aware push to each recipient device.
create or replace function public.queue_helpies_in_app_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  emergency boolean := new.urgency = 'emergency';
begin
  insert into public.notifications (id, user_id, kind, title, message, created_at)
  select
    gen_random_uuid(),
    hm.user_id,
    'alert',
    case when emergency then 'Emergency Helpies request' else 'Helpies request' end,
    case when emergency
      then 'A housemate sent an emergency request. Open Helpies for details.'
      else 'A housemate asked for assistance. Open Helpies to respond.' end,
    now()
  from public.household_members hm
  where hm.household_id = new.household_id
    and hm.user_id <> new.reporter_id;
  return new;
end;
$$;

revoke all on function public.queue_helpies_in_app_notifications() from public, anon, authenticated;

drop trigger if exists emergency_alerts_in_app_notifications on public.emergency_alerts;
create trigger emergency_alerts_in_app_notifications
  after insert on public.emergency_alerts
  for each row execute function public.queue_helpies_in_app_notifications();
