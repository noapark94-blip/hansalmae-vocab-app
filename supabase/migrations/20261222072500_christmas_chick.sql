-- Daily activity is recorded in Korea time on student login and session checks.
insert into public.emblem_settings(id,name,image_path,condition_type,condition_value,sort_order,enabled)
values ('event_christmas_2026','별빛 루돌삐','./images/emblems/event-christmas.png','CHRISTMAS_2026','1',22,true);

create function public.gift_christmas_chick_2026() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  insert into public.student_emblems(user_id,emblem_id)
  values (new.user_id,'event_christmas_2026')
  on conflict (user_id,emblem_id) do nothing;
  return new;
end;
$$;
revoke all on function public.gift_christmas_chick_2026() from public,anon,authenticated;
grant execute on function public.gift_christmas_chick_2026() to service_role;

create trigger gift_christmas_chick_2026
after insert or update of last_seen_at on public.student_daily_activity
for each row when (
 new.activity_date between date '2026-12-22' and date '2026-12-31'
 and new.last_seen_at >= timestamptz '2026-12-22 00:00:00+09'
 and new.last_seen_at < timestamptz '2027-01-01 00:00:00+09'
)
execute function public.gift_christmas_chick_2026();

insert into public.student_emblems(user_id,emblem_id)
select distinct user_id,'event_christmas_2026' from public.student_daily_activity
where activity_date between date '2026-12-22' and date '2026-12-31'
 and last_seen_at >= timestamptz '2026-12-22 00:00:00+09'
 and last_seen_at < timestamptz '2027-01-01 00:00:00+09'
on conflict (user_id,emblem_id) do nothing;
