-- Run in a subtransaction. All fixtures and test awards roll back even on success.
do $test$
declare u uuid; v uuid; rid uuid; book uuid; qs jsonb; ans jsonb; a battle_room_rewards; b battle_room_rewards; k int; n int; tally int; before_xp int;
begin
 select id into book from word_sets where enabled limit 1;
 for k in 1..7 loop
  u:=gen_random_uuid(); v:=gen_random_uuid(); rid:=gen_random_uuid();
  insert into auth.users(id) values(u),(v);
  insert into profiles(id,student_id,display_name) values(u,'__xp_'||left(u::text,12),'검증1'),(v,'__xp_'||left(v::text,12),'검증2');
  n:=case when k=4 then 6 else 10 end;
  select jsonb_agg(jsonb_build_object('correctId','a','word','test','meaning','뜻','options','[]'::jsonb)),
   jsonb_object_agg(i||':'||u,jsonb_build_object('choice','a')) ||
   jsonb_object_agg(i||':'||v,jsonb_build_object('choice',case when k in(3,5) or i in(0,1,2,4,5,6,8,9) then 'a' else 'b' end))
   into qs,ans from generate_series(0,n-1)i;
  insert into battle_rooms(id,host,title,capacity,status,round,questions,answers,settings,castle,sync_enabled)
   values(rid,u,'검증',2,'finished',n-1,qs,ans,jsonb_build_object('game',case when k in(2,3,4) then 'castle' else 'festival' end,'count',10,'kind','standard','source',book,'mode','engToKor','start',1,'end',1,'seconds',10),
   jsonb_build_object('blue',100,'red',case k when 3 then 100 when 4 then 0 else 50 end,'stats',jsonb_build_object(u::text,jsonb_build_object('points',500),v::text,jsonb_build_object('points',case k when 3 then 500 else 200 end))),true);
  insert into battle_room_members(room_id,user_id,seat,person,score,side,elapsed_ms) values(rid,u,0,'{}',n,'blue',1020),(rid,v,1,'{}',case when k in(3,5) then n when k=4 then 5 else 8 end,'red',1100);
  update battle_room_members set side=case when user_id=u then 'blue' else 'red' end where room_id=rid;
  if k in (6,7) then
   with prior as (insert into battle_rooms(host,title,capacity,status,settings) values(u,'한도',2,'finished','{}') returning id)
   insert into battle_room_rewards(room_id,user_id,opponents,reward_day,eligible_count,points,xp) select id,u,array[v],(now() at time zone 'Asia/Seoul')::date,case k when 6 then 96 else 100 end,0,0 from prior;
  end if;
  select coalesce(max(total_xp),0) into before_xp from student_experience where user_id=u;
  perform battle_room_settle(rid); perform battle_room_settle(rid);
  select * into strict a from battle_room_rewards where room_id=rid and user_id=u;
  select * into strict b from battle_room_rewards where room_id=rid and user_id=v;
  select coalesce(max(total_xp),0)-before_xp into tally from student_experience where user_id=u;
  if a.xp<> (array[65,70,65,54,65,28,0])[k] or a.points<>(array[5,5,3,5,5,2,0])[k] or tally<>a.xp
   or b.xp<>(array[41,36,65,23,65,41,41])[k] or b.points<>(array[3,1,3,1,5,3,3])[k] then
    raise exception 'fixture % failed % % % % %',k,a.xp,a.points,b.xp,b.points,tally;
  end if;
  if k=1 and (battle_room_view(rid,u)#>>'{reward,xpDetail,perfect}')::int is distinct from 10 then raise exception 'missing breakdown'; end if;
 end loop;
 raise exception using errcode='ZX271', message='discard fixtures';
exception when sqlstate 'ZX271' then null;
end $test$;
