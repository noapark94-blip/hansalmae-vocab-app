-- Serialize edits with joins and starts. Finished scores stay on the original room.
create function public.battle_room_edit(p_actor uuid,p_id uuid,p_rematch boolean,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare
  r battle_rooms;
  target uuid := p_id;
  new_capacity int := (p_payload->>'capacity')::int;
  new_settings jsonb := p_payload->'settings';
  new_password text;
  player record;
  next_seat int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,91));
  select * into r from battle_rooms where id=p_id for update;
  if not found or r.host<>p_actor or not exists (
    select 1 from battle_room_members m join profiles p on p.id=m.user_id
    where m.room_id=p_id and m.user_id=p_actor and m.left_at is null and p.enabled and p.role='student'
  ) then raise exception '참가 중인 방장만 변경할 수 있어요.'; end if;
  if r.status <> (case when p_rematch then 'finished' else 'waiting' end) then
    raise exception '현재는 방 설정을 변경할 수 없어요.';
  end if;
  if p_rematch and r.next_room is not null then
    return battle_room_view(r.next_room,p_actor);
  end if;
  if new_capacity is null or new_capacity not between 2 and 8 or
     char_length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 40 then
    raise exception '방 이름과 최대 인원을 확인해주세요.';
  end if;
  if new_capacity < (select count(*) from battle_room_members where room_id=p_id and left_at is null) then
    raise exception '현재 참가자 수보다 정원을 줄일 수 없어요.';
  end if;
  if exists(select 1 from battle_room_members where room_id=p_id and left_at is null
            and not battle_room_allowed(user_id,new_settings)) then
    raise exception '참가자 모두에게 배정된 단어장을 선택해주세요.';
  end if;
  new_password := r.password_hash;
  if p_payload->>'clearPassword'='true' then
    new_password := null;
  elsif coalesce(p_payload->>'password','')<>'' then
    new_password := extensions.crypt(p_payload->>'password',extensions.gen_salt('bf',6));
  end if;
  if p_rematch then
    target := (battle_room_play(p_actor,'rematch',p_id)->>'id')::uuid;
  else
    if new_capacity < r.capacity then
      for player in select user_id,seat from battle_room_members where room_id=p_id and left_at is null order by seat loop
        if player.seat<>next_seat then
          update battle_room_members set seat=next_seat where room_id=p_id and user_id=player.user_id;
        end if;
        next_seat := next_seat+1;
      end loop;
    end if;
    if new_settings is distinct from r.settings then
      update battle_room_members set ready=false where room_id=p_id;
    end if;
  end if;
  update battle_rooms set title=btrim(p_payload->>'title'),capacity=new_capacity,
    settings=new_settings,password_hash=new_password,updated_at=clock_timestamp() where id=target;
  return battle_room_view(target,p_actor);
end; $$;
revoke all on function public.battle_room_edit(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.battle_room_edit(uuid,uuid,boolean,jsonb) to service_role;

-- Keep the existing round synchronization and reconnect logic in place.
do $migration$
declare definition text;
begin
  definition:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
  if strpos(definition,'update battle_rooms set next_room=r.id where id=u;')=0
     or strpos(definition,'elsif p_action=''start'' then')=0
     or strpos(definition,'elsif p_action=''ready'' and r.status=''waiting'' then')=0
  then raise exception 'Unexpected battle room actions'; end if;
  definition:=replace(definition,'update battle_rooms set next_room=r.id where id=u;', $copy$
   update battle_rooms set next_room=r.id where id=u;
   insert into battle_room_messages(room_id,sender,kind,body,created_at)
     select r.id,msg.sender,msg.kind,msg.body,msg.created_at from battle_room_messages msg where msg.room_id=u order by msg.id;
  $copy$);
  definition:=replace(definition,'elsif p_action=''start'' then',$start$
  elsif p_action='start' then
    if p_payload ? 'expectedSettings' and p_payload->'expectedSettings' is distinct from r.settings then
      raise exception '출제 조건이 변경됐어요. 다시 시작해주세요.';
    end if;
  $start$);
  definition:=replace(definition,'elsif p_action=''ready'' and r.status=''waiting'' then',$ready$
  elsif p_action='ready' and r.status='waiting' then
    if p_payload ? 'expectedSettings' and p_payload->'expectedSettings' is distinct from r.settings then
      raise exception '바뀐 출제 조건을 확인하고 다시 준비해주세요.';
    end if;
  $ready$);
  execute definition;
  definition:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
  if strpos(definition,'''nextRoom'',r.next_room')=0 then raise exception 'Unexpected battle room view';end if;
  execute replace(definition,'''nextRoom'',r.next_room','''locked'',r.password_hash is not null,''nextRoom'',r.next_room');
end;$migration$;
