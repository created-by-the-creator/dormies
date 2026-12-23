-- One-tap non-emergency Helpies requests use a general assistance category.
-- The prior constraint only permitted the SOS modal's five emergency types,
-- so templated quick requests were rejected before they could be saved.
alter table public.emergency_alerts
  drop constraint if exists emergency_alerts_emergency_type_check;

alter table public.emergency_alerts
  add constraint emergency_alerts_emergency_type_check
  check (emergency_type in (
    'Medical',
    'Security',
    'Fire / Hazard',
    'Utility',
    'General Emergency',
    'General assistance'
  ));
