create or replace function public.dragon_hell_clear_count(p_user_id uuid)
returns integer language sql stable security invoker set search_path = ''
as $$
  select count(distinct nullif(raw_result->>'roomId',''))::integer
  from public.test_results
  where user_id = p_user_id and test_kind = 'battle' and status = 'completed'
    and grade = 'WIN' and raw_result->>'game' = 'dragon'
    and raw_result#>>'{settings,level}' = '3';
$$;
revoke all on function public.dragon_hell_clear_count(uuid) from public, anon, authenticated;
grant execute on function public.dragon_hell_clear_count(uuid) to service_role;

insert into public.emblem_settings(id,name,image_path,condition_type,condition_value,sort_order,enabled)
values ('achievement_dragon_slayer','드래곤 슬레이어','./images/emblems/achievement-dragon-slayer.png','DRAGON_HELL_CLEAR_COUNT','3'::jsonb,23,true)
on conflict (id) do nothing;
