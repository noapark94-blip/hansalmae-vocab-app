alter table public.battle_room_members add column unanswered_run smallint not null default 0 check (unanswered_run between 0 and 3);
do $patch$
declare orig text; body text; anchor text;
begin
 orig:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
 anchor:='update battle_room_members set left_at=fresh,connection_lost=true';
 body:=replace(orig,anchor,$s$-- A reconnect breaks the run. Keep the existing disconnect timer.
  update battle_room_members set unanswered_run=0 where room_id=r.id and user_id=p_actor
   and left_at is null and unanswered_run>0 and seen_at<fresh-interval '6 seconds';
  $s$||anchor);
 if body=orig then raise exception 'heartbeat changed';end if;
 orig:=body;
 anchor:='r.reveal_until:=fresh+interval ''2 seconds'';';
 if array_length(string_to_array(orig,anchor),1)<>2 then raise exception 'round finalization changed';end if;
 body:=replace(orig,anchor,$s$-- Count exactly once after scoring this round, including its Castle damage.
     if not r.solo_mode then
      update battle_room_members set unanswered_run=case
       when seen_at<fresh-interval '6 seconds' or (r.answers ? (r.round::text||':'||user_id::text)) then 0
       else unanswered_run+1 end
       where room_id=r.id and left_at is null;
      update battle_room_members set left_at=fresh
       where room_id=r.id and left_at is null and unanswered_run=3;
      if found then
       if not exists(select 1 from battle_room_members where room_id=r.id and left_at is null) then
        r.status:='closed'; r.reason:='모든 참가자가 퇴장했어요.';
       elsif not exists(select 1 from battle_room_members where room_id=r.id and user_id=r.host and left_at is null) then
        select user_id into r.host from battle_room_members where room_id=r.id and left_at is null order by seen_at>=fresh-interval '6 seconds' desc,joined_at,user_id limit 1;
       end if;
      end if;
     end if;
     $s$||anchor);
 execute body;
 orig:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
 anchor:='''connectionLost'',connection_lost,';
 body:=replace(orig,anchor,anchor||$s$'unansweredRun',case when user_id=p_actor then unanswered_run else 0 end,$s$);
 if body=orig then raise exception 'view changed';end if;
 execute body;
end;$patch$;
