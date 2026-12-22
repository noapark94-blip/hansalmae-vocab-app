-- Keep historical unlocks and XP intact, retire the trainer from use.
update public.emblem_settings set enabled=false where id='achievement_vocab_trainer';
update public.student_emblems set equipped=false where emblem_id='achievement_vocab_trainer' and equipped;
update public.emblem_settings set enabled=true where id='event_christmas_2026';

create or replace function public.gift_christmas_chick_2026() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if statement_timestamp() >= timestamptz '2026-12-22 00:00:00+09'
 and statement_timestamp() < timestamptz '2027-01-01 00:00:00+09'
 and exists(select 1 from public.profiles where id=new.user_id and role='student' and enabled) then
  insert into public.student_emblems(user_id,emblem_id)
  values (new.user_id,'event_christmas_2026')
  on conflict (user_id,emblem_id) do nothing;
 end if;
 return new;
end;
$$;
-- Existing trigger also checks the activity date and last_seen_at in KST.
alter table public.student_daily_activity enable trigger gift_christmas_chick_2026;
insert into public.student_emblems(user_id,emblem_id)
select distinct a.user_id,'event_christmas_2026' from public.student_daily_activity a
join public.profiles p on p.id=a.user_id and p.role='student' and p.enabled
where a.activity_date between date '2026-12-22' and date '2026-12-31'
 and a.last_seen_at >= timestamptz '2026-12-22 00:00:00+09'
 and a.last_seen_at < timestamptz '2027-01-01 00:00:00+09'
 and statement_timestamp() < timestamptz '2027-01-01 00:00:00+09'
on conflict (user_id,emblem_id) do nothing;
