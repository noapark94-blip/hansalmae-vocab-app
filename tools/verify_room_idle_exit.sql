-- Run in a subtransaction. All fixtures and test awards roll back even on success.
do $test$
declare ids uuid[]; j int; outdata jsonb; u uuid; v uuid; rid uuid; book uuid; qs jsonb; ans jsonb; a battle_room_rewards; b battle_room_rewards; k int; n int; tally int; before_xp int;
begin
 select id into book from word_sets where enabled limit 1;
 for k in 1..2 loop
  u:=gen_random_uuid(); v:=gen_random_uuid(); rid:=gen_random_uuid();
  insert into auth.users(id) values(u),(v);
  insert into profiles(id,student_id,display_name) values(u,'__xp_'||left(u::text,12),'검증1'),(v,'__xp_'||left(v::text,12),'검증2');
  n:=case when k=4 then 6 else 10 end;
  select jsonb_agg(jsonb_build_object('correctId','a','word','test','meaning','뜻','options','[{"id":"a"},{"id":"b"}]'::jsonb)),
   jsonb_object_agg(i||':'||u,jsonb_build_object('choice','a')) ||
   jsonb_object_agg(i||':'||v,jsonb_build_object('choice',case when k in(3,5) or i in(0,1,2,4,5,6,8,9) then 'a' else 'b' end))
   into qs,ans from generate_series(0,n-1)i;
  insert into battle_rooms(id,host,title,capacity,status,round,questions,answers,settings,castle,sync_enabled)
   values(rid,u,'검증',4,'playing',0,qs,'{}',jsonb_build_object('game',case when k in(2,3,4) then 'castle' else 'festival' end,'count',10,'kind','standard','source',book,'mode','engToKor','start',1,'end',1,'seconds',10),
   '{"blue":5000,"red":5000,"stats":{}}',true);
  insert into battle_room_members(room_id,user_id,seat,person,score,side,elapsed_ms) values(rid,u,0,'{}',n,'blue',1020),(rid,v,1,'{}',case when k in(3,5) then n when k=4 then 5 else 8 end,'red',1100);
  update battle_room_members set side=case when user_id=u then 'blue' else 'red' end where room_id=rid;

 ids:=array[u,v,gen_random_uuid(),gen_random_uuid()];
 for j in 3..4 loop
 insert into auth.users(id) values(ids[j]);
 insert into profiles(id,student_id,display_name) values(ids[j],'__xp_'||left(ids[j]::text,12),'검증');
 insert into battle_room_members(room_id,user_id,seat,person) values(rid,ids[j],j-1,'{}');
 end loop;
 update battle_room_members set score=0,elapsed_ms=0,side=case when user_id in (u,ids[4]) then 'blue' else 'red' end where room_id=rid;

 for i in 0..9 loop
  update battle_rooms set round_at=clock_timestamp()-interval '1 second' where id=rid;
  if i=2 then update battle_room_members set seen_at=clock_timestamp()-interval '9 seconds' where room_id=rid and user_id=ids[3];end if;
  perform battle_room_play(ids[4],'answer',rid,jsonb_build_object('round',i,'choice','a'));
  if i>=2 then perform battle_room_play(v,'answer',rid,jsonb_build_object('round',i,'choice','b'));end if;
  if i>2 then perform battle_room_play(ids[3],'answer',rid,jsonb_build_object('round',i,'choice','a'));end if;
  update battle_rooms set round_at=clock_timestamp()-interval '12 seconds' where id=rid;
  perform battle_room_play(ids[4],'poll',rid);
  outdata:=battle_room_play(u,'poll',rid);
  if not exists(select 1 from jsonb_array_elements(outdata->'members') m where m->>'id'=u::text and (m->>'unansweredRun')::int=least(3,i+1) and (m->>'left')::boolean=(i>=2)) then raise exception 'run %, %',k,i;end if;
  if i>=2 and (outdata->>'host'=u::text or exists(select 1 from battle_room_members where room_id=rid and user_id<>u and (left_at is not null or unanswered_run<>0))) then raise exception 'host, reset or offline failed';end if;
  update battle_rooms set reveal_until=clock_timestamp()-interval '1 second' where id=rid and reveal_until is not null;
  perform battle_room_play(ids[4],'poll',rid);
 end loop;
 if (select count(*) from battle_room_rewards where room_id=rid and xp>0)<>3 or not exists(select 1 from battle_room_rewards where room_id=rid and user_id=u and xp=0 and points=0) then raise exception 'reward %',k;end if;
 end loop;
 raise exception using errcode='ZX271', message='discard fixtures';
exception when sqlstate 'ZX271' then null;
end $test$;
