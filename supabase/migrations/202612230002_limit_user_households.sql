-- A user may belong to at most two households. Serialize membership changes
-- per user so simultaneous joins from multiple devices cannot exceed the cap.
create or replace function public.enforce_household_membership_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  membership_count integer;
begin
  if tg_op = 'UPDATE'
    and new.user_id = old.user_id
    and new.household_id = old.household_id then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('dormies-household-membership:' || new.user_id::text, 0)
  );

  -- Let harmless retries of an existing membership remain idempotent.
  if exists (
    select 1
    from public.household_members hm
    where hm.user_id = new.user_id
      and hm.household_id = new.household_id
  ) then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.user_id = new.user_id then
    select count(*) into membership_count
    from public.household_members hm
    where hm.user_id = new.user_id
      and hm.household_id <> old.household_id;
  else
    select count(*) into membership_count
    from public.household_members hm
    where hm.user_id = new.user_id;
  end if;

  if membership_count >= 2 then
    raise exception 'A user can belong to a maximum of two households. Leave one household before joining another.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_household_membership_limit() from public, anon, authenticated;

drop trigger if exists household_members_enforce_two_households on public.household_members;
create trigger household_members_enforce_two_households
  before insert or update of user_id, household_id on public.household_members
  for each row execute function public.enforce_household_membership_limit();
