-- Spectators are never participants, synchronization peers or reward recipients.
create table public.castle_watchers(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 room_id uuid not null references public.battle_rooms(id) on delete cascade,
 seen_at timestamptz not null default clock_timestamp()
);
create index castle_watchers_room on public.castle_watchers(room_id,seen_at);
alter table public.castle_watchers enable row level security;
revoke all on public.castle_watchers from public,anon,authenticated;
grant select,insert,update,delete on public.castle_watchers to service_role;

create function public.castle_watch_count(p_room uuid) returns int language sql stable
set search_path=public as $$
 select count(*)::int from castle_watchers where room_id=p_room and seen_at>now()-interval '20 seconds'
$$;

-- Invalidate existing passes on password changes, closure or mode switches.
create function public.castle_room_change() returns trigger language plpgsql set search_path=public as $$
begin
 if new.password_hash is distinct from old.password_hash or new.status='closed' or
    new.settings->>'game' is distinct from 'castle' then
  delete from castle_watchers where room_id=new.id;
 end if;
 if new.status='waiting' and new.settings->>'game'='castle' and new.settings->>'teamMode'='random'
    and (old.settings->>'teamMode' is distinct from 'random' or old.settings->>'game' is distinct from 'castle') then
  perform castle_shuffle(new.id);
 end if;
 return new;
end;$$;

create function public.castle_shuffle(p_room uuid) returns void language sql set search_path=public as $$
 with shuffled as (select user_id,row_number() over(order by random()) n from battle_room_members
   where room_id=p_room and left_at is null)
 update battle_room_members m set side=case when s.n%2=1 then 'blue' else 'red' end,ready=false
 from shuffled s where m.room_id=p_room and m.user_id=s.user_id
$$;
create trigger castle_room_change after update of password_hash,settings,status on public.battle_rooms
for each row execute function public.castle_room_change();

create function public.castle_roster_change() returns trigger language plpgsql set search_path=public as $$
declare rid uuid;
begin
 if tg_op='INSERT' then
  delete from castle_watchers where user_id=new.user_id;
  rid:=new.room_id;
 else rid:=old.room_id;end if;
 if exists(select 1 from battle_rooms where id=rid and status='waiting' and settings->>'game'='castle'
    and settings->>'teamMode'='random') then perform castle_shuffle(rid);end if;
 return null;
end;$$;
create trigger castle_roster_change after insert or delete on public.battle_room_members
for each row execute function public.castle_roster_change();

create function public.castle_action(p_actor uuid,p_id uuid,p_action text,p_value text default '')
returns jsonb language plpgsql security invoker set search_path=public,extensions as $$
declare r battle_rooms; fresh timestamptz; q jsonb; n int; active boolean;
begin
 if p_action='unwatch' then
  delete from castle_watchers where user_id=p_actor and room_id=p_id;
  return '{}'::jsonb;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,91));
 select * into r from battle_rooms where id=p_id for update;
 fresh:=clock_timestamp();
 if not found or r.settings->>'game' is distinct from 'castle' or r.status='closed'
  or not exists(select 1 from profiles where id=p_actor and enabled and role='student') then
  return jsonb_build_object('error','관전 또는 팀 선택이 가능한 방이 아니에요.');end if;
 if p_action in ('side','shuffle') then
  if r.status<>'waiting' or not exists(select 1 from battle_room_members where room_id=p_id and user_id=p_actor and left_at is null)
   then raise exception '대기 중인 참가자만 팀을 바꿀 수 있어요.';end if;
  if p_action='shuffle' and r.host=p_actor and r.settings->>'teamMode'='random' then
   perform castle_shuffle(p_id);
  elsif p_action='side' and r.settings->>'teamMode'='free' and p_value in ('blue','red') then
   update battle_room_members set side=p_value where room_id=p_id and user_id=p_actor and side is distinct from p_value;
   if found then update battle_room_members set ready=false where room_id=p_id;end if;
  else raise exception '현재 팀 배정 방식에서는 변경할 수 없어요.';end if;
  return battle_room_view(p_id,p_actor);
 end if;
 if p_action not in ('watch','watchpoll') then raise exception '잘못된 요청입니다.';end if;
 select exists(select 1 from castle_watchers where user_id=p_actor and room_id=p_id and seen_at>fresh-interval '20 seconds') into active;
 if p_action='watchpoll' and not active then return jsonb_build_object('error','관전이 종료됐어요. 다시 입장해주세요.');end if;
 if (r.status not in ('waiting','playing') and not(active and r.status='finished'))
 or exists(select 1 from battle_room_members m join battle_rooms b on b.id=m.room_id where m.user_id=p_actor and
   (m.room_id=p_id or (b.status in ('waiting','playing') and m.left_at is null)))
 or exists(select 1 from battle_room_members m join battle_blocks b on
   (b.actor=p_actor and b.target=m.user_id) or (b.target=p_actor and b.actor=m.user_id)
   where m.room_id=p_id and m.left_at is null)
 or not battle_room_allowed(p_actor,r.settings) then
  delete from castle_watchers where user_id=p_actor and room_id=p_id;
  return jsonb_build_object('error','이 방을 관전할 수 없어요. 참가 중인 방이 있다면 먼저 나와주세요.');end if;
 if not active then
  if castle_watch_count(p_id)>=3 then return jsonb_build_object('error','관전석 3자리가 모두 찼어요.');end if;
  if r.password_hash is not null then
   insert into battle_room_attempts(user_id,attempts,window_at) values(p_actor,1,fresh)
   on conflict(user_id) do update set attempts=case when battle_room_attempts.window_at<fresh-interval '1 minute' then 1 else battle_room_attempts.attempts+1 end,
   window_at=case when battle_room_attempts.window_at<fresh-interval '1 minute' then fresh else battle_room_attempts.window_at end returning attempts into n;
   if n>8 then return jsonb_build_object('error','1분 후 다시 시도해주세요.');end if;
   if extensions.crypt(coalesce(p_value,''),r.password_hash) is distinct from r.password_hash then
    return jsonb_build_object('error','비밀번호가 맞지 않아요.');end if;
  end if;
 end if;
 if r.status='finished' then delete from castle_watchers where user_id=p_actor;
 else
  insert into castle_watchers(user_id,room_id,seen_at) values(p_actor,p_id,fresh)
   on conflict(user_id) do update set room_id=excluded.room_id,seen_at=excluded.seen_at;
 end if;
 if r.status='playing' and fresh>=r.round_at then q:=r.questions->r.round;end if;
 return jsonb_build_object('spectator',true,'id',r.id,'settings',r.settings,'title',r.title,'status',r.status,
  'castle',r.castle,'round',r.round,'revealUntil',r.reveal_until,'serverNow',fresh,'watchCount',castle_watch_count(p_id),
  'question',case when q is not null then jsonb_build_object('prompt',q->>'prompt','options',
   (select jsonb_agg(jsonb_build_object('text',v->>'text','correct',r.reveal_until is not null and v->>'id'=q->>'correctId') order by md5((v->>'id')||p_actor::text)) from jsonb_array_elements(q->'options') v)) end,
  'members',(select coalesce(jsonb_agg(jsonb_build_object('name',person->>'name','image',person->>'image','id',user_id,'side',side,'score',score,'ready',ready,
   'online',seen_at>=fresh-interval '6 seconds','left',left_at is not null) order by seat),'[]'::jsonb) from battle_room_members where room_id=p_id));
end;$$;

do $migration$
declare body text;
begin
 body:=pg_get_functiondef('public.castle_teams(uuid,uuid,jsonb)'::regprocedure);
 body:=replace(body,'if not found or r.host', $f$if not found or coalesce(r.settings->>'teamMode','host')<>'host' or r.host$f$);
 if strpos(body,'teamMode')=0 then raise exception 'castle_teams mismatch';end if;
 execute body;
 body:=pg_get_functiondef('public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure);
 body:=replace(body,'''id'',listed_room.id,',$f$'id',listed_room.id,'watchCount',castle_watch_count(listed_room.id),'watching',exists(select 1 from castle_watchers w where w.room_id=listed_room.id and w.user_id=p_actor and w.seen_at>fresh-interval '20 seconds'),$f$);
 if strpos(body,'castle_watch_count')=0 then raise exception 'lobby mismatch';end if;
 execute body;
 body:=pg_get_functiondef('public.battle_room_view(uuid,uuid)'::regprocedure);
 body:=replace(body,'''id'',r.id,''title''',$f$'id',r.id,'watchCount',castle_watch_count(r.id),'title'$f$);
 if strpos(body,'castle_watch_count')=0 then raise exception 'view mismatch';end if;
 execute body;
end;$migration$;
revoke all on function public.castle_watch_count(uuid),public.castle_shuffle(uuid),public.castle_room_change(),public.castle_roster_change(),public.castle_action(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.castle_watch_count(uuid),public.castle_shuffle(uuid),public.castle_action(uuid,uuid,text,text) to service_role;
