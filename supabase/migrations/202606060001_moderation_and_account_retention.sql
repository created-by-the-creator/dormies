create table if not exists public.platform_moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_moderators enable row level security;
grant select on public.platform_moderators to authenticated;

create or replace function public.is_dormies_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.platform_moderators
    where user_id = auth.uid()
  );
$$;

grant execute on function public.is_dormies_moderator() to authenticated;
revoke all on function public.is_dormies_moderator() from public;

drop policy if exists "Moderators can read their own appointment" on public.platform_moderators;
create policy "Moderators can read their own appointment"
  on public.platform_moderators for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  reported_user_id uuid references auth.users (id) on delete set null,
  household_id uuid not null,
  announcement_id uuid references public.announcements (id) on delete set null,
  post_title text not null,
  post_content text not null,
  reason text not null check (reason in (
    'inappropriate_content',
    'harassment_or_threats',
    'false_or_misleading',
    'financial_misinformation',
    'other'
  )),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'verified', 'dismissed')),
  moderation_action text check (moderation_action in ('dismiss', 'remove_post', 'suspend', 'terminate')),
  moderator_notes text,
  moderator_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index if not exists content_reports_one_per_reporter_post
  on public.content_reports (reporter_id, announcement_id)
  where reporter_id is not null and announcement_id is not null;
create index if not exists content_reports_pending_first
  on public.content_reports (status, created_at desc);

alter table public.content_reports enable row level security;
grant select, insert on public.content_reports to authenticated;

drop policy if exists "Household members can report another user's post" on public.content_reports;
create policy "Household members can report another user's post"
  on public.content_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and reported_user_id is not null
    and reported_user_id <> auth.uid()
    and announcement_id is not null
    and status = 'pending'
    and exists (
      select 1
      from public.household_members hm
      where hm.household_id = content_reports.household_id
        and hm.user_id = auth.uid()
    )
    and exists (
      select 1
      from public.announcements a
      where a.id = content_reports.announcement_id
        and a.household_id = content_reports.household_id
        and a.author_id = content_reports.reported_user_id
        and a.title = content_reports.post_title
        and a.content = content_reports.post_content
    )
  );

drop policy if exists "Appointed moderators can read reports" on public.content_reports;
create policy "Appointed moderators can read reports"
  on public.content_reports for select to authenticated
  using (public.is_dormies_moderator());

create table if not exists public.account_activity (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null,
  anonymized_at timestamptz
);

alter table public.account_activity enable row level security;

create or replace function public.touch_account_activity()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  active_user_id uuid := auth.uid();
begin
  if active_user_id is null then
    raise exception 'Authentication is required to record account activity.';
  end if;

  insert into public.account_activity (user_id, last_seen_at)
  values (active_user_id, now())
  on conflict (user_id) do update
    set last_seen_at = greatest(public.account_activity.last_seen_at, excluded.last_seen_at)
    where public.account_activity.anonymized_at is null;
end;
$$;

revoke all on function public.touch_account_activity() from public;
grant execute on function public.touch_account_activity() to authenticated;

insert into public.account_activity (user_id, last_seen_at)
select id, coalesce(last_sign_in_at, created_at)
from auth.users
on conflict (user_id) do nothing;
