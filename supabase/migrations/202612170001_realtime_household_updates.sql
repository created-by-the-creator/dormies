do $$
declare
  table_to_add text;
begin
  if not exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    raise exception 'The Supabase Realtime publication is unavailable.';
  end if;

  foreach table_to_add in array array[
    'announcements',
    'packages',
    'bills',
    'lost_found_items',
    'emergency_alerts',
    'house_rules',
    'bill_payments',
    'emergency_acknowledgements',
    'household_members',
    'notifications'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_to_add
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_to_add);
    end if;
  end loop;
end;
$$;
