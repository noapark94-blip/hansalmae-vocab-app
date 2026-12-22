alter table public.student_daily_activity disable trigger gift_christmas_chick_2026;
update public.emblem_settings set enabled = false where id = 'event_christmas_2026';
delete from public.student_emblems where emblem_id = 'event_christmas_2026';
