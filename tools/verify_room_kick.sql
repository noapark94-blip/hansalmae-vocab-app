-- Run in a subtransaction. All fixtures and test awards roll back even on success.
do $test$
declare w uuid; t text; h jsonb; u uuid; v uuid; rid uuid; book uuid; qs jsonb; ans jsonb; a battle_room_rewards; b battle_room_rewards; k int; n int; tally int; before_xp int;
begin
 select id into book from word_sets where enabled limit 1;
 for k in 1..2 loop
  u:=gen_random_uuid(); v:=gen_random_uuid(); rid:=gen_random_uuid();
  insert into auth.users(id) values(u),(v);
  insert into profiles(id,student_id,display_name) values(u,'__xp_'||left(u::text,12),'검증1'),(v,'__xp_'||left(v::text,12),'검증2');
  n:=case when k=4 then 6 else 10 end;
  select jsonb_agg(jsonb_build_object('correctId','a','word','test','meaning','뜻','options','[]'::jsonb)),
   jsonb_object_agg(i||':'||u,jsonb_build_object('choice','a')) ||
   jsonb_object_agg(i||':'||v,jsonb_build_object('choice',case when k in(3,5) or i in(0,1,2,4,5,6,8,9) then 'a' else 'b' end))
   into qs,ans from generate_series(0,n-1)i;
  insert into battle_rooms(id,host,title,capacity,status,round,questions,answers,settings,castle,sync_enabled)
   values(rid,u,'검증',2,'waiting',0,qs,ans,jsonb_build_object('game',case when k in(2,3,4) then 'castle' else 'festival' end,'count',10,'kind','standard','source',book,'mode','engToKor','start',1,'end',1,'seconds',10),
   jsonb_build_object('blue',100,'red',case k when 3 then 100 when 4 then 0 else 50 end,'stats',jsonb_build_object(u::text,jsonb_build_object('points',500),v::text,jsonb_build_object('points',case k when 3 then 500 else 200 end))),true);
  insert into battle_room_members(room_id,user_id,seat,person,score,side,elapsed_ms) values(rid,u,0,battle_person(u),n,'blue',1020),(rid,v,1,battle_person(v),case when k in(3,5) then n when k=4 then 5 else 8 end,'red',1100);
  update battle_room_members set side=case when user_id=u then 'blue' else 'red' end where room_id=rid;

  set local role service_role; h:=battle_room_view(rid,u);
  t:=h->'visits'->>v::text;
  begin perform battle_room_kick(v,rid,u,'member',h->'visits'->>u::text);raise exception using errcode='ZX002';exception when raise_exception then if sqlerrm not like '현재 방장%' then raise;end if;end;
  perform battle_room_kick(u,rid,v,'member',t);
  if battle_room_play(v,'poll',rid)->>'kicked' is distinct from 'true' then raise exception 'notice'; end if;
  h:=battle_room_play(v,'join',rid,'{"protocol":2}');
  if h->>'me' is distinct from v::text or exists(select 1 from room_kick_notice where room_id=rid) then raise exception 'rejoin %',h->>'error';end if;
  if k=2 then
   reset role;w:=gen_random_uuid();insert into auth.users(id) values(w);
   insert into profiles(id,student_id,display_name) values(w,'__xp_'||left(w::text,12),'관전검증');
   set local role service_role;for j in 1..2 loop
    if j=2 then update battle_rooms set status='playing',round_at=now()+interval '5 seconds' where id=rid;end if;
    perform castle_action(w,rid,'watch');
    t:=battle_room_view(rid,u)#>>'{watchers,0,visit}';
    if t is null or battle_room_view(rid,v)->>'watchers' is not null then raise exception 'watchlist';end if;
    perform battle_room_kick(u,rid,w,'watcher',t);
    if castle_action(w,rid,'watchpoll')->>'kicked' is distinct from 'true' then raise exception 'watch notice';end if;
    perform castle_action(w,rid,'watch');
    if castle_watch_count(rid)<>1 or exists(select 1 from room_kick_notice where room_id=rid) then raise exception 'watch rejoin';end if;
    begin perform battle_room_kick(u,rid,w,'watcher',t);raise exception using errcode='ZX003';exception when raise_exception then if sqlerrm not like '관전자 목록%' then raise;end if;end;
   end loop;
  end if;
  update battle_rooms set status='playing',round_at=now()+interval '5 seconds' where id=rid;
  begin perform battle_room_kick(u,rid,v,'member',t);raise exception using errcode='ZX004';exception when raise_exception then if sqlerrm not like '지금은%' then raise;end if;end;
  update battle_room_members set seen_at=clock_timestamp()-interval '25 seconds' where room_id=rid and user_id=v;
  perform battle_room_play(u,'poll',rid);
  if exists(select 1 from battle_room_members where room_id=rid and left_at is not null) then raise exception 'early timeout';end if;
  update battle_room_members set seen_at=clock_timestamp()-interval '31 seconds' where room_id=rid and user_id=v;
  perform battle_room_play(u,'poll',rid);
  if not exists(select 1 from battle_room_members where room_id=rid and user_id=v and connection_lost and left_at is not null) then raise exception 'timeout';end if;reset role;
 end loop;
 
 raise exception using errcode='ZX271', message='discard fixtures';
exception when sqlstate 'ZX271' then null;
end $test$;
select count(*) leftover from profiles where student_id like '\_\_xp\_%';
