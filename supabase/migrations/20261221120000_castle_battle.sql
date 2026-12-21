alter table public.battle_rooms add column castle jsonb not null default '{}';
alter table public.battle_room_members add column side text check(side in ('blue','red'));
-- A host may switch an existing waiting room to team play.
with seats as (
  select m.room_id,m.user_id,row_number() over(partition by m.room_id order by m.seat) as n
  from public.battle_room_members m join public.battle_rooms r on m.room_id=r.id
  where r.status='waiting' and m.left_at is null
)
update public.battle_room_members m set side=case when seats.n%2=1 then 'blue' else 'red' end
from seats where m.room_id=seats.room_id and m.user_id=seats.user_id;

-- New arrivals go to the smaller side. A random tie break varies pairs.
create function public.castle_assign() returns trigger language plpgsql set search_path=public as $$
declare balance integer;
begin
  select coalesce(sum(case side when 'blue' then 1 when 'red' then -1 else 0 end),0)
    into balance from battle_room_members where room_id=new.room_id and left_at is null;
  new.side:=case when balance<0 or (balance=0 and random()<0.5) then 'blue' else 'red' end;
  return new;
end;$$;
create trigger castle_assign before insert on public.battle_room_members for each row execute function public.castle_assign();

create function public.castle_teams(p_actor uuid,p_id uuid,p_teams jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare r battle_rooms; n integer; blues integer;
begin
  select * into r from battle_rooms where id=p_id for update;
  if not found or r.host<>p_actor or r.status<>'waiting' or r.settings->>'game' is distinct from 'castle'
     or not exists(select 1 from battle_room_members where room_id=p_id and user_id=p_actor and left_at is null)
    then raise exception '대기 중인 방장만 팀을 편성할 수 있어요.';end if;
  select count(*),count(*) filter(where p_teams->>user_id::text='blue') into n,blues
    from battle_room_members where room_id=p_id and left_at is null;
  if n<2 or abs(2*blues-n)>1 or exists(select 1 from battle_room_members where room_id=p_id and left_at is null
     and coalesce(p_teams->>user_id::text,'') not in ('red','blue'))
    then raise exception '참가자를 확인하고 두 팀의 인원 차이를 1명 이내로 맞춰주세요.';end if;
  if exists(select 1 from battle_room_members where room_id=p_id and side is distinct from (p_teams->>user_id::text)) then
    update battle_room_members set side=p_teams->>user_id::text,ready=false where room_id=p_id and left_at is null;
  end if;
  return battle_room_view(p_id,p_actor);
end;$$;

-- Called once, under battle_room_play's row lock, when the round is revealed.
create function public.castle_round(r public.battle_rooms) returns jsonb
language plpgsql security invoker set search_path=public as $$
declare
  stats jsonb:=coalesce(r.castle->'stats','{}');
  damage jsonb:='{}'; effects jsonb:='{}';
  player record; team text; streak int; power numeric; hits int; party int;
  fastest int; bonus int; attack text; points int;
begin
  select min((r.answers->(r.round||':'||user_id)->>'ms')::int) into fastest
  from battle_room_members where room_id=r.id and left_at is null
    and r.answers->(r.round||':'||user_id)->>'choice'=r.questions->r.round->>'correctId';
  foreach team in array array['blue','red'] loop
    power:=0; hits:=0; party:=0; attack:=''; bonus:=0;
    for player in select user_id::text as uid,r.answers->(r.round||':'||user_id) as answer
      from battle_room_members where room_id=r.id and side=team and left_at is null loop
      party:=party+1; streak:=0; points:=0;
      if player.answer->>'choice'=r.questions->r.round->>'correctId' then
        hits:=hits+1;
        streak:=coalesce((stats->player.uid->>'streak')::int,0)+1;
        points:=80;
        if (player.answer->>'ms')::int=fastest then bonus:=12;points:=points+12;end if;
        if streak%5=0 then points:=points+35;attack:='번개';
        elsif streak%3=0 then points:=points+20;if attack<>'번개' then attack:='대포';end if;end if;
      end if;
      power:=power+points-case when points>0 and (player.answer->>'ms')::int=fastest then 12 else 0 end;
      stats:=stats||jsonb_build_object(player.uid,jsonb_build_object('streak',streak,
        'best',greatest(streak,coalesce((stats->player.uid->>'best')::int,0)),
        'points',points+coalesce((stats->player.uid->>'points')::int,0)));
    end loop;
    if party>0 then
      power:=power/party+bonus;
      if hits=party and (select count(*) from battle_room_members where room_id=r.id and left_at is null)>2 then
        power:=power+15;
        if party>1 then attack:='합동'||case when attack='' then '' else '·'||attack end;end if;
      end if;
    end if;
    damage:=damage||jsonb_build_object(team,round(power*10/(r.settings->>'count')::numeric));
    effects:=effects||jsonb_build_object(team,case when hits=0 then '' when attack<>'' then attack when bonus>0 then '속공' else '공격' end);
  end loop;
  return jsonb_build_object('stats',stats,'damage',damage,'effects',effects,'round',r.round,
    'blue',greatest(0,coalesce((r.castle->>'blue')::int,1000)-(damage->>'red')::int),
    'red',greatest(0,coalesce((r.castle->>'red')::int,1000)-(damage->>'blue')::int));
end;$$;
revoke all on function public.castle_round(public.battle_rooms),public.castle_teams(uuid,uuid,jsonb),public.castle_assign() from public,anon,authenticated;
grant execute on function public.castle_round(public.battle_rooms),public.castle_teams(uuid,uuid,jsonb) to service_role;

do $migration$
declare body text;
begin
 body:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
 body:=replace(body,'r.questions:=p_payload->''questions'';', $start$
    if r.settings->>'game'='castle' then
      if exists(select 1 from battle_room_members where room_id=r.id and side is null)
        or abs((select sum(case side when 'blue' then 1 else -1 end) from battle_room_members where room_id=r.id))>1
        then raise exception '팀 편성에서 두 팀 인원을 맞춰주세요.';end if;
      r.castle:='{"blue":1000,"red":1000}';
    end if;
    r.questions:=p_payload->'questions';$start$);
 body:=replace(body,'r.reveal_until:=fresh+interval ''2 seconds'';', $reveal$
     if r.settings->>'game'='castle' and not r.solo_mode then
       r.castle:=castle_round(r);
       if r.castle->>'red'='0' or r.castle->>'blue'='0' then
         select jsonb_agg(v order by idx) into r.questions from jsonb_array_elements(r.questions) with ordinality a(v,idx) where idx<=r.round+1;
       end if;
     end if;
     r.reveal_until:=fresh+interval '2 seconds';$reveal$);
 body:=replace(body,'if n=0 then r.status:=''closed'';', $exit$
  if n>0 and r.settings->>'game'='castle' and (select count(distinct side) from battle_room_members where room_id=r.id and left_at is null)<2 then
    r.status:='finished';r.reason:='한 팀이 모두 퇴장해 대전을 종료했어요.';
    r.castle:=r.castle||jsonb_build_object('forfeit',true);
  elsif n=0 then r.status:='closed';$exit$);
 body:=replace(body,'update battle_rooms set solo_mode=r.solo_mode','update battle_rooms set castle=r.castle,solo_mode=r.solo_mode');
 if strpos(body,'castle_round(r)')=0 or strpos(body,'castle=r.castle')=0 or strpos(body,'팀 편성에서')=0 or strpos(body,'forfeit')=0 then raise exception 'Unexpected room logic';end if;
 execute body;
 body:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
 body:=replace(body,'''settings'',r.settings','''settings'',r.settings,''castle'',r.castle');
 body:=replace(body,'''seat'',seat','''seat'',seat,''side'',side');
 if strpos(body,'''castle'',r.castle')=0 or strpos(body,'''side'',side')=0 then raise exception 'Unexpected room view';end if;
 execute body;
 body:=pg_get_functiondef('public.battle_room_settle(uuid)'::regprocedure);
 body:=replace(body,'if allowed>0 then',$reward$
  if r.settings->>'game'='castle' then
    place:=case when r.castle->>'blue'=r.castle->>'red' then 0
      when (r.castle->>m.side)::int>least((r.castle->>'blue')::int,(r.castle->>'red')::int) then 1 else 2 end;
    pts:=floor((case place when 1 then 5 when 0 then 3 else 1 end)*allowed/10.0);
  end if;
  if allowed>0 then$reward$);
 body:=replace(body,'case when place=1 then ''WIN''','case when place=0 then ''DRAW'' when place=1 then ''WIN''');
 if strpos(body,'''DRAW''')=0 or strpos(body,'r.castle->>m.side')=0 then raise exception 'Unexpected settlement';end if;
 execute body;
end;$migration$;
