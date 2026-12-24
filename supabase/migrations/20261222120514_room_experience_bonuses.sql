-- Existing reward rows retain NULL and their original totals.
alter table public.battle_room_rewards add column xp_detail jsonb;
do $migration$
declare body text;
begin
 body:=pg_get_functiondef('public.battle_room_settle(uuid)'::regprocedure);
 if strpos(body,'xp:=correct*2+floor(5*allowed/10.0);')=0 or
    strpos(body,'insert into battle_room_rewards values(')=0 or
    strpos(body,'::date,point_count,pts,xp);')=0 or
    strpos(body,'if allowed>0 then')=0 or strpos(body,'declare point_count int;')=0
 then raise exception 'Unexpected room settlement'; end if;
 body:=replace(body,'declare point_count int;', 'declare detail jsonb; run int; best int; idx int; mvp int; point_count int;');
 body:=replace(body,'xp:=correct*2+floor(5*allowed/10.0);','xp:=0; detail:=null;');
 body:=replace(body,'if allowed>0 then',$part$if allowed>0 then
   -- place now reflects either personal rank or the Castle outcome.
   if not coalesce(r.solo_mode,false) then
    run:=0; best:=0; mvp:=0;
    for idx in 0..(allowed-1) loop
     if r.answers->(idx::text||':'||m.user_id::text)->>'choice'=r.questions->idx->>'correctId' then
      run:=run+1; best:=greatest(best,run);
     else run:=0; end if;
    end loop;
    if r.settings->>'game'='castle' and m.score>0 and
       (r.castle->'stats'->(m.user_id::text)->>'points')::int =
        (select max((r.castle->'stats'->(b.user_id::text)->>'points')::int)
         from battle_room_members b where b.room_id=r.id and b.left_at is null and b.score>0)
    then mvp:=5; end if;
    detail:=jsonb_build_object(
     'base',allowed,'correct',correct*3,
     'rank',case when r.settings->>'game'='castle' then 0 when place=1 then 10 when place=2 then 5 else 0 end,
     'team',case when r.settings->>'game'='castle' then case place when 1 then 10 when 0 then 5 else 0 end else 0 end,
     'three',case when best>=3 then 2 else 0 end,
     'five',case when best>=5 then 3 else 0 end,
     'perfect',case when allowed=n and correct=n then 10 else 0 end,
     'mvp',mvp);
    select sum(value::int) into xp from jsonb_each_text(detail);
   end if;$part$);
 body:=replace(body,'insert into battle_room_rewards values(','insert into battle_room_rewards(room_id,user_id,opponents,reward_day,eligible_count,points,xp,xp_detail) values(');
 body:=replace(body,'::date,point_count,pts,xp);','::date,point_count,pts,xp,detail);');
 execute body;
 body:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
 if strpos(body,'''eligibleCount'',eligible_count) from battle_room_rewards')=0 then raise exception 'Unexpected room view'; end if;
 execute replace(body,'''eligibleCount'',eligible_count) from battle_room_rewards','''eligibleCount'',eligible_count,''xpDetail'',xp_detail) from battle_room_rewards');
end $migration$;
