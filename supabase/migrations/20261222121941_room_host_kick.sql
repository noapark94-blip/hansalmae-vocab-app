-- Only the current visit can be removed. A notice never gates a join.
alter table public.castle_watchers add column visit uuid not null default gen_random_uuid();
create table public.room_kick_notice(
 room_id uuid references public.battle_rooms(id) on delete cascade,
 user_id uuid references public.profiles(id) on delete cascade,
 primary key(room_id,user_id)
);
alter table public.room_kick_notice enable row level security;
revoke all on public.room_kick_notice from public,anon,authenticated;
grant select,insert,delete on public.room_kick_notice to service_role;
create function public.clear_room_notice() returns trigger language plpgsql set search_path=public as $$
begin
 delete from room_kick_notice where room_id=new.room_id and user_id=new.user_id;
 return null;
end;$$;
revoke all on function public.clear_room_notice() from public,anon,authenticated;
create trigger clear_room_notice after insert on public.battle_room_members for each row execute function public.clear_room_notice();
create trigger clear_watch_notice after insert on public.castle_watchers for each row execute function public.clear_room_notice();
create trigger clear_watch_notice_move after update of room_id on public.castle_watchers for each row when (old.room_id<>new.room_id) execute function public.clear_room_notice();

do $patch$
declare body text; orig text;
begin
 orig:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
 body:=replace(orig,'''watchCount'',castle_watch_count(r.id),',$s$'watchCount',castle_watch_count(r.id),
 'visits',case when r.host=p_actor and r.status='waiting' then
 (select jsonb_object_agg(b.user_id,b.joined_at) from battle_room_members b where b.room_id=r.id and b.left_at is null) end,
 'watchers',case when r.host=p_actor and r.status in ('waiting','playing') and r.settings->>'game'='castle' then
 (select coalesce(jsonb_agg(jsonb_build_object('id',w.user_id,'name',p.display_name,'visit',w.visit) order by w.user_id),'[]')
 from castle_watchers w join profiles p on p.id=w.user_id where w.room_id=r.id and w.seen_at>now()-interval '20 seconds') end,$s$);
 if body=orig then raise exception 'view changed';end if;
 execute body;
 orig:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
 body:=replace(orig,'if me_member.user_id is null then',$s$if me_member.user_id is null and p_action='poll' and exists(select 1 from room_kick_notice where room_id=p_id and user_id=p_actor) then return jsonb_build_object('kicked',true);end if;
  if me_member.user_id is null then$s$);
 if body=orig then raise exception 'play changed';end if;
 execute body;
 orig:=pg_get_functiondef('public.castle_action(uuid,uuid,text,text)'::regprocedure);
 body:=replace(orig,'if p_action=''watchpoll'' and not active then',$s$if p_action='watchpoll' and not active and exists(select 1 from room_kick_notice where room_id=p_id and user_id=p_actor) then return jsonb_build_object('kicked',true);end if;
 if p_action='watchpoll' and not active then$s$);
 if body=orig then raise exception 'watch changed';end if;
 execute body;
end;$patch$;

create function public.battle_room_kick(p_actor uuid,p_id uuid,p_target uuid,p_kind text,p_visit text)
returns jsonb language plpgsql set search_path=public as $$
declare r battle_rooms;
begin
 select * into r from battle_rooms where id=p_id for update;
 if not found or r.host is distinct from p_actor or p_actor=p_target or not exists(
 select 1 from battle_room_members where room_id=p_id and user_id=p_actor and left_at is null and seen_at>=clock_timestamp()-interval '30 seconds')
 then raise exception '현재 방장만 다른 사람을 내보낼 수 있어요.';end if;
 if p_kind='member' and r.status='waiting' then
  delete from battle_room_members where room_id=p_id and user_id=p_target and left_at is null and joined_at=p_visit::timestamptz;
  if not found then raise exception '참가자 목록이 바뀌었어요.';end if;
  update battle_room_members set ready=false where room_id=p_id;
 elsif p_kind='watcher' and r.status in ('waiting','playing') and r.settings->>'game'='castle' then
  delete from castle_watchers where room_id=p_id and user_id=p_target and visit=p_visit::uuid and seen_at>clock_timestamp()-interval '20 seconds';
  if not found then raise exception '관전자 목록이 바뀌었어요.';end if;
 else raise exception '지금은 내보낼 수 없어요.';end if;
 insert into room_kick_notice values(p_id,p_target) on conflict do nothing;
 return battle_room_view(p_id,p_actor);
end;$$;
revoke all on function public.battle_room_kick(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.battle_room_kick(uuid,uuid,uuid,text,text) to service_role;
