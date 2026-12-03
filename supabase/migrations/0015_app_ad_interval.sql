-- Jeda antar pengalihan iklan dapat diatur admin dari /dashboard/ads.
alter table public.app_ad_settings
  add column if not exists interval_minutes smallint not null default 5;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.app_ad_settings'::regclass
      and conname = 'app_ad_settings_interval_minutes_check'
  ) then
    alter table public.app_ad_settings
      add constraint app_ad_settings_interval_minutes_check
      check (interval_minutes between 1 and 120);
  end if;
end $$;

comment on column public.app_ad_settings.interval_minutes is
  'Jeda dalam menit (1-120) sebelum akun non-premium dialihkan ke tautan iklan berikutnya.';
