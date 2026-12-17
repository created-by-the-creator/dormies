create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

revoke all on schema net from public, anon, authenticated;
revoke all on all tables in schema net from public, anon, authenticated;
revoke all on all sequences in schema net from public, anon, authenticated;

create table if not exists public.device_push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.device_push_tokens enable row level security;
grant select, insert, update, delete on public.device_push_tokens to authenticated;

drop policy if exists "Users can read their own push tokens" on public.device_push_tokens;
create policy "Users can read their own push tokens"
  on public.device_push_tokens for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users can register their own push tokens" on public.device_push_tokens;
create policy "Users can register their own push tokens"
  on public.device_push_tokens for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own push tokens" on public.device_push_tokens;
create policy "Users can update their own push tokens"
  on public.device_push_tokens for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete their own push tokens" on public.device_push_tokens;
create policy "Users can delete their own push tokens"
  on public.device_push_tokens for delete to authenticated
  using (user_id = auth.uid());

create or replace function public.queue_household_push()
returns trigger
language plpgsql
security definer
set search_path = public, net, vault, pg_temp
as $$
declare
  project_url text;
  push_secret text;
begin
  select decrypted_secret into project_url
  from vault.decrypted_secrets
  where name = 'dormies_project_url';

  select decrypted_secret into push_secret
  from vault.decrypted_secrets
  where name = 'dormies_push_secret';

  if project_url is null or push_secret is null then
    raise warning 'Dormies background push is not configured; skipped event for %.%', tg_table_schema, tg_table_name;
    return new;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/send-household-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Dormies-Push-Secret', push_secret
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'schema', tg_table_schema,
      'table', tg_table_name,
      'record', to_jsonb(new)
    )
  );
  return new;
end;
$$;

revoke all on function public.queue_household_push() from public, anon, authenticated;

drop trigger if exists announcements_queue_household_push on public.announcements;
create trigger announcements_queue_household_push
  after insert on public.announcements
  for each row execute function public.queue_household_push();

drop trigger if exists emergency_alerts_queue_household_push on public.emergency_alerts;
create trigger emergency_alerts_queue_household_push
  after insert on public.emergency_alerts
  for each row execute function public.queue_household_push();

drop trigger if exists notifications_queue_household_push on public.notifications;
create trigger notifications_queue_household_push
  after insert on public.notifications
  for each row execute function public.queue_household_push();
