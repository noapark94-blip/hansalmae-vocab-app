create or replace function public.zombie_survivor_best(p_user_id uuid)
returns integer language sql stable security invoker set search_path = ''
as $$
  select coalesce(max(waves),0)::integer from public.zombie_runs where player=p_user_id;
$$;
revoke all on function public.zombie_survivor_best(uuid) from public, anon, authenticated;
grant execute on function public.zombie_survivor_best(uuid) to service_role;

insert into public.emblem_settings(id,name,image_path,condition_type,condition_value,sort_order,enabled)
values ('achievement_last_survivor','최후의 생존자','./images/emblems/achievement-last-survivor.png','ZOMBIE_ENDLESS_BEST','20'::jsonb,24,true)
on conflict (id) do nothing;
