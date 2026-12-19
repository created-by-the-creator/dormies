-- DueBuddy: notify every household member when a bill reaches its 3-day window.
-- One row per bill/due date keeps the reminder idempotent even if the job runs
-- several times a day (or is retried after a failure).
create table if not exists public.bill_due_reminders (
  bill_id uuid not null references public.bills (id) on delete cascade,
  due_date date not null,
  notified_at timestamptz not null default now(),
  primary key (bill_id, due_date)
);

alter table public.bill_due_reminders enable row level security;
revoke all on public.bill_due_reminders from public, anon, authenticated;
grant select, insert on public.bill_due_reminders to service_role;

create or replace function public.notify_upcoming_bills()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  bill_row record;
  member_row record;
  today_ph date := (now() at time zone 'Asia/Manila')::date;
  days_left integer;
  when_text text;
  notified_bills integer := 0;
begin
  for bill_row in
    select b.id, b.household_id, b.title, b.amount, b.due_date::date as due_on
    from public.bills b
    where b.status = 'Upcoming'
      and b.due_date::date between today_ph and today_ph + interval '3 days'
      and not exists (
        select 1
        from public.bill_due_reminders r
        where r.bill_id = b.id and r.due_date = b.due_date::date
      )
  loop
    insert into public.bill_due_reminders (bill_id, due_date)
    values (bill_row.id, bill_row.due_on)
    on conflict (bill_id, due_date) do nothing;

    -- Another run claimed this bill first.
    if not found then
      continue;
    end if;

    days_left := bill_row.due_on - today_ph;
    when_text := case days_left
      when 0 then 'today'
      when 1 then 'tomorrow'
      else 'in ' || days_left || ' days'
    end;

    -- One notification row per member: the existing notifications trigger
    -- fans each row out to that user's registered push tokens.
    for member_row in
      select hm.user_id
      from public.household_members hm
      where hm.household_id = bill_row.household_id
    loop
      insert into public.notifications (id, user_id, kind, title, message, created_at)
      values (
        gen_random_uuid(),
        member_row.user_id,
        'bill',
        'Bill due ' || when_text,
        format(
          '%s (₱%s) is due %s on %s. Open DueBuddy to review it.',
          bill_row.title,
          bill_row.amount,
          when_text,
          to_char(bill_row.due_on, 'FMDay, FMDD Month YYYY')
        ),
        now()
      );
    end loop;

    notified_bills := notified_bills + 1;
  end loop;

  return notified_bills;
end;
$$;

revoke all on function public.notify_upcoming_bills() from public, anon, authenticated;

-- Ensure pg_cron is available, then schedule the daily reminder job.
-- Supabase's pg_cron after-create grant script can fail with
-- "2BP01 dependent privileges exist" if it is enabled from SQL while the
-- extension is partially set up. We tolerate that here: if pg_cron is already
-- installed (the usual case) its state is simply reused; if it truly is not
-- available, the function still works when invoked manually.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      create extension if not exists pg_cron with schema extensions;
    exception when others then
      raise notice 'Could not create pg_cron here (%); enable it in Dashboard -> Database -> Extensions, then re-run this block to schedule the job.', sqlerrm;
    end;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and to_regclass('cron.job') is not null then
    if not exists (select 1 from cron.job where jobname = 'dormies-due-bill-reminders') then
      perform cron.schedule(
        'dormies-due-bill-reminders',
        '0 23 * * *', -- 07:00 Asia/Manila, daily
        'select public.notify_upcoming_bills();'
      );
    end if;
  else
    raise notice 'pg_cron is unavailable; daily reminder job not scheduled.';
  end if;
end $$;
