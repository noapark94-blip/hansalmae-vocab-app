-- Preserve the original per-round damage, including overkill on the final strike.
-- Before a knockout, lost HP is exactly the other side's cumulative damage.
do $migration$
declare
  body text;
  old_text text;
  new_text text;
begin
  body:=pg_get_functiondef('public.castle_round(public.battle_rooms)'::regprocedure);
  old_text:=$old$return jsonb_build_object('stats',stats,$old$;
  new_text:=$new$
  declare
    blue_total int:=1000-coalesce((r.castle->>'red')::int,1000)+(damage->>'blue')::int;
    red_total int:=1000-coalesce((r.castle->>'blue')::int,1000)+(damage->>'red')::int;
  begin
    return jsonb_build_object(
      'totalDamage',jsonb_build_object('blue',blue_total,'red',red_total),
      'tiebreakWinner',case when blue_total>=1000 and red_total>=1000 then
        case when blue_total>red_total then 'blue' when red_total>blue_total then 'red' end
      end,
      'stats',stats,$new$;
  if strpos(body,old_text)=0 then raise exception 'Unexpected Castle round';end if;
  body:=replace(body,old_text,new_text);
  old_text:=$old$-(damage->>'blue')::int));$old$;
  if strpos(body,old_text)=0 then raise exception 'Unexpected damage calculation';end if;
  execute replace(body,old_text,old_text||' end;');

  body:=pg_get_functiondef('public.battle_room_settle(uuid)'::regprocedure);
  body:=replace(body,'declare r battle_rooms;', 'declare point_count int; r battle_rooms;');
  old_text:=$old$if m.left_at is not null or r.reason is not null or pair_left=0 then allowed:=0;end if;$old$;
  if strpos(body,old_text)=0 then raise exception 'Unexpected room reward limits';end if;
  body:=replace(body,old_text,old_text||$new$
  point_count:=allowed;
  if allowed>0 and r.settings->>'game'='castle' and not r.solo_mode
     and not coalesce((r.castle->>'forfeit')::boolean,false)
     and (r.castle->>'blue'='0' or r.castle->>'red'='0') and n<(r.settings->>'count')::int then
    -- Charge the same daily quota used for points. XP and test history use actual questions.
    point_count:=least((r.settings->>'count')::int,(battle_reward_allowance(m.user_id)->>'remaining')::int);
  end if;$new$);
  body:=replace(body,$old$place:=case when r.castle->>'blue'=r.castle->>'red' then 0$old$,
    $new$place:=case when r.castle->>'tiebreakWinner' in ('blue','red')
      then case when m.side=r.castle->>'tiebreakWinner' then 1 else 2 end
      when r.castle->>'blue'=r.castle->>'red' then 0$new$);
  body:=replace(body,'when 0 then 3 else 1 end)*allowed/10.0','when 0 then 3 else 1 end)*point_count/10.0');
  body:=replace(body,'::date,allowed,pts,xp);','::date,point_count,pts,xp);');
  if strpos(body,'declare point_count int')=0 or strpos(body,'tiebreakWinner')=0 or strpos(body,'*point_count/10.0')=0 or strpos(body,'::date,point_count,pts,xp)')=0 then raise exception 'Unexpected room settlement';end if;
  execute body;

  -- Freeze the number of visible questions at termination, even during a countdown.
  body:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
  old_text:=$old$jsonb_build_object('forfeit',true)$old$;
  if strpos(body,old_text)=0 then raise exception 'Unexpected room termination';end if;
  execute replace(body,old_text,$new$jsonb_build_object('forfeit',true,'reviewCount',
    r.round+case when r.round_at<=fresh or r.reveal_until is not null then 1 else 0 end)$new$);

  body:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
  old_text:=$old$with ordinality t(v,i);$old$;
  if strpos(body,old_text)=0 then raise exception 'Unexpected room review';end if;
  execute replace(body,old_text,$new$with ordinality t(v,i)
   where not coalesce((r.castle->>'forfeit')::boolean,false)
      or i<=coalesce((r.castle->>'reviewCount')::int,
        r.round+case when r.round_at<=r.updated_at or r.reveal_until is not null then 1 else 0 end);
  review:=coalesce(review,'[]'::jsonb);$new$);
end;
$migration$;
