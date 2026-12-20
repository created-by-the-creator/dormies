-- Shared comment threads for Board posts and Lost & Found listings.
create table if not exists public.announcement_comments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.lost_found_comments (
  id uuid primary key default gen_random_uuid(),
  lost_found_item_id uuid not null references public.lost_found_items (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists announcement_comments_thread_idx
  on public.announcement_comments (announcement_id, created_at);
create index if not exists lost_found_comments_thread_idx
  on public.lost_found_comments (lost_found_item_id, created_at);

alter table public.announcement_comments enable row level security;
alter table public.lost_found_comments enable row level security;
grant select, insert on public.announcement_comments to authenticated;
grant select, insert on public.lost_found_comments to authenticated;

drop policy if exists "Household members can read Board comments" on public.announcement_comments;
create policy "Household members can read Board comments"
  on public.announcement_comments for select to authenticated
  using (exists (
    select 1 from public.household_members hm
    where hm.household_id = announcement_comments.household_id and hm.user_id = auth.uid()
  ));

drop policy if exists "Household members can comment on Board posts" on public.announcement_comments;
create policy "Household members can comment on Board posts"
  on public.announcement_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = announcement_comments.household_id and hm.user_id = auth.uid()
    )
    and exists (
      select 1 from public.announcements a
      where a.id = announcement_comments.announcement_id and a.household_id = announcement_comments.household_id
    )
  );

drop policy if exists "Household members can read Lost and Found comments" on public.lost_found_comments;
create policy "Household members can read Lost and Found comments"
  on public.lost_found_comments for select to authenticated
  using (exists (
    select 1 from public.household_members hm
    where hm.household_id = lost_found_comments.household_id and hm.user_id = auth.uid()
  ));

drop policy if exists "Household members can comment on Lost and Found items" on public.lost_found_comments;
create policy "Household members can comment on Lost and Found items"
  on public.lost_found_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = lost_found_comments.household_id and hm.user_id = auth.uid()
    )
    and exists (
      select 1 from public.lost_found_items item
      where item.id = lost_found_comments.lost_found_item_id and item.household_id = lost_found_comments.household_id
    )
  );

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['announcement_comments', 'lost_found_comments'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end $$;
