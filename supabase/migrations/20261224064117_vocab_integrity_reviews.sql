set local lock_timeout='3s';
create schema if not exists vocab_guard;
revoke all on schema vocab_guard from public,anon,authenticated;
create table vocab_guard.samples (
 uid uuid not null references public.profiles(id) on delete cascade, run uuid not null,
 mode text not null, started timestamptz not null default clock_timestamp(),
 ms integer[] not null default '{}', primary key(uid,run)
);
create index guard_started on vocab_guard.samples(started);
create table vocab_guard.reviews (
 id uuid primary key default gen_random_uuid(), uid uuid not null references public.profiles(id) on delete cascade,
 run uuid not null, mode text not null, risk int not null, evidence jsonb not null,
 decision text not null default 'pending', opened timestamptz default now(), decided timestamptz,
 result_id uuid, saved_points int, unique(uid,run)
);
alter table vocab_guard.samples enable row level security;
alter table vocab_guard.reviews enable row level security;
create index guard_pending on vocab_guard.reviews(decision,opened desc);
create function vocab_guard.assess(t integer[], n int, good int, exits int, blocked int, too_short boolean, missing boolean)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare total int; fast int; sd numeric; avg_ms numeric; risk int:=0; reasons text[]:='{}';
begin
 select count(*),count(*) filter(where v<280),round(stddev_pop(v)),round(avg(v))
 into total,fast,sd,avg_ms from unnest(t) v where v between 0 and 3600000;
 if total>=12 and fast*5>=4*total then risk:=50;reasons:=array_append(reasons,'매우 짧은 응답 반복');end if;
 if total>=15 and sd<=22 and avg_ms<2500 then risk:=risk+40;reasons:=array_append(reasons,'응답 간격이 거의 일정함');end if;
 if risk>0 and n>=12 and good*100>=95*n then risk:=risk+12;reasons:=array_append(reasons,'빠르거나 일정한 응답과 높은 정답률');end if;
 if exits>=3 then risk:=greatest(40,risk+15);reasons:=array_append(reasons,'답변 전 화면 이탈 반복');end if;
 if blocked>=3 then risk:=greatest(60,risk+40);reasons:=array_append(reasons,'자동 클릭 차단 반복');end if;
 if too_short then risk:=greatest(risk,85);reasons:=array_append(reasons,'서버 측정 시간이 필수 전환 시간보다 짧음');end if;
 if missing then risk:=greatest(risk,40);reasons:=array_append(reasons,'시험 시간 자료 누락 · 구버전 또는 연결 확인');end if;
 return jsonb_build_object('risk',least(100,risk),'reasons',reasons,'ms',t,'n',n,'good',good,'fast',fast,'sd',sd,'avg',avg_ms,'exits',exits,'blocked',blocked);
end$$;

create function vocab_guard.coop_sample() returns trigger language plpgsql security definer set search_path=pg_catalog,vocab_guard as $$
declare p jsonb; prev jsonb; a jsonb; delay numeric; is_z boolean:=new.state->'settings'->>'game'='zombie';
begin
 if old.state->>'stage' is distinct from 'playing' then return new;end if;
 if not coalesce(is_z,false) and new.state->'answers' is not distinct from old.state->'answers' then return new;end if;
 for p in select value from jsonb_array_elements(new.state->'players') loop
  delay:=null;
  if is_z then
   select value into prev from jsonb_array_elements(old.state->'players') where value->>'uid'=p->>'uid';
   if (p->>'n')::int=(prev->>'n')::int+1 and (prev->>'n')::int>0 then
    delay:=1000*((p->>'at')::numeric-(prev->>'at')::numeric);
   end if;
  else
   a:=new.state->'answers'->(p->>'id');
   if a is not null and old.state->'answers'->(p->>'id') is null then
    delay:=1000*((a->>'when')::numeric-(new.state->>'start')::numeric);
   end if;
  end if;
  if delay between 0 and 3600000 then
   insert into samples as s(uid,run,mode,ms) values((p->>'uid')::uuid,new.id,case when is_z then 'zombie' else 'dragon' end,array[round(delay)::int])
   on conflict(uid,run) do update set ms=(s.ms||excluded.ms)[greatest(1,cardinality(s.ms)-58):];
  end if;
 end loop;
 return new;
end$$;
create trigger integrity_coop after update of state on public.dragon_rooms for each row execute function vocab_guard.coop_sample();

create function vocab_guard.check_result() returns trigger language plpgsql security definer set search_path=pg_catalog,vocab_guard as $$
declare r uuid; m text; t integer[]; ev jsonb; info jsonb; begun timestamptz; short boolean:=false; missing boolean:=false;
 lost int:=0; blocked int:=0; risk int; n int; good int; student uuid; result uuid; pts int;
begin
 if tg_table_name='zombie_runs' then
  student:=new.player;r:=new.room_id;n:=new.attempts;good:=new.correct;m:='zombie';
  select ms into t from samples where uid=student and run=r;
 else
  student:=new.user_id;n:=new.question_count;good:=new.correct_count;result:=new.id;pts:=new.points;
  if new.test_kind='free' then
   if exists(select 1 from public.test_results where id=new.id) then return new;end if;
   r:=new.id;m:='free';info:=new.raw_result->'integrity';
   select started into begun from samples where uid=student and run=r and mode='free';
   if jsonb_typeof(info->'ms')='array' then
    select array_agg(case when v ~ '^[0-9]{1,7}$' then least(v::int,3600000) end order by i) into t
     from jsonb_array_elements_text(info->'ms') with ordinality a(v,i) where i<=2000;
   end if;
   if info->>'exits' ~ '^[0-9]{1,5}$' then lost:=(info->>'exits')::int;end if;
   if info->>'blocked' ~ '^[0-9]{1,5}$' then blocked:=(info->>'blocked')::int;end if;
   missing:=n>=12 and (begun is null or coalesce(cardinality(array_remove(t,null)),0)<>n);
   short:=begun is not null and n>=12 and extract(epoch from clock_timestamp()-begun)<(n-1)*1.2;
  elsif new.test_kind='battle' and new.raw_result->>'roomId' ~* '^[0-9a-f-]{36}$' then
   r:=(new.raw_result->>'roomId')::uuid;
   select mode,ms into m,t from samples where uid=student and run=r;
   if m is null then
    select case when b.settings->>'game'='castle' then 'castle' else 'solo' end,
     array(select (v->>'ms')::int from jsonb_each(b.answers) a(k,v) where split_part(k,':',2)=student::text order by split_part(k,':',1)::int)
     into m,t from public.battle_rooms b where b.id=r;
   end if;
  else return new;end if;
 end if;
 if m is null then return new;end if;
 ev:=assess(t,n,good,lost,blocked,short,missing);risk:=(ev->>'risk')::int;
 if risk>=40 then
  insert into reviews as rev(uid,run,mode,risk,evidence,result_id,saved_points)
  values(student,r,m,risk,ev,result,pts)
  on conflict(uid,run) do update set result_id=coalesce(rev.result_id,excluded.result_id),saved_points=coalesce(rev.saved_points,excluded.saved_points)
  where rev.decision='pending';
  if tg_table_name='test_results' and exists(select 1 from reviews where uid=student and run=r and reviews.risk>=80 and decision<>'clear') then new.points:=0;end if;
 end if;
 return new;
end$$;
create trigger integrity_result before insert on public.test_results for each row execute function vocab_guard.check_result();
create trigger integrity_endless before insert on public.zombie_runs for each row execute function vocab_guard.check_result();
create function public.vocab_review(digest_text text, op text, item uuid default null, page_no int default 0)
returns jsonb language plpgsql security definer set search_path=pg_catalog,vocab_guard as $$
declare actor uuid; rr reviews; data jsonb;
begin
 if op='begin' then
  select user_id into actor from public.student_active_sessions where token_hash=digest_text and expires_at>now();
  if actor is null or item is null then raise exception 'login required';end if;
  if (select count(*) from samples where uid=actor and started>now()-interval '1 minute' and mode='free')<12 then
   insert into samples(uid,run,mode) values(actor,item,'free') on conflict do nothing;
  end if;
  return 'true'::jsonb;
 end if;
 if not exists(select from public.admin_sessions where token_hash=digest_text and expires_at>now()) then raise exception 'staff required';end if;
 if op in ('clear','exclude') and item is not null then
  select * into strict rr from reviews where id=item for update;
  
  if rr.result_id is not null and rr.saved_points is not null then
   update public.test_results set points=case when op='clear' then rr.saved_points else 0 end
   where id=rr.result_id and user_id=rr.uid and points=case when rr.decision='exclude' or (rr.decision='pending' and rr.risk>=80) then 0 else rr.saved_points end;
   if not found then raise exception 'result changed';end if;
  end if;
  update reviews set decision=op,decided=now() where id=item;
 elsif op not in ('list','count') then raise exception 'invalid operation';end if;
 if op='count' then return (select to_jsonb(count(*)) from reviews where decision='pending' and risk>=60);end if;
 delete from samples where started<now()-interval '7 days';
 delete from reviews where decided<now()-interval '90 days' and decision='clear';
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into data from (
  select v.id,p.display_name as name,p.student_id as student,v.mode,v.opened,v.decision,v.evidence,v.risk,v.saved_points as points
  from reviews v join public.profiles p on p.id=v.uid
  order by (decision='pending') desc, risk desc,opened desc,v.id limit 31 offset least(greatest(page_no,0),10000)*30
 ) x;
 return data;
end$$;
revoke all on function public.vocab_review(text,text,uuid,int) from public,anon,authenticated;
grant execute on function public.vocab_review(text,text,uuid,int) to service_role;
revoke all on all functions in schema vocab_guard from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.zombie_ladder(actor uuid, book_id text, seats integer, party boolean, weekly boolean, focus uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
with eligible as (
 select r.*,jsonb_build_object('name',p.display_name,'image',r.emblem,'correct',r.correct,'attempts',r.attempts,'me',r.player=actor) member
 from public.zombie_runs r join public.profiles p on p.id=r.player
 where not exists (select 1 from vocab_guard.reviews v where v.run=r.room_id and v.uid=r.player and (v.decision='exclude' or (v.decision='pending' and v.risk>=80))) and r.source_id=book_id and r.party_size=seats and r.attempts>0 and p.enabled and p.role='student'
 and (not weekly or r.day>=date_trunc('week',now() at time zone 'Asia/Seoul')::date)
), scores as (
 select room_id,array_agg(player order by player) roster,min(waves) waves,
 sum(correct) good,sum(attempts) total,jsonb_agg(member order by seat) members,
 bool_or(player=actor) mine,max(day) played
 from eligible
 group by room_id,case when not party then player end
 having not party or count(*)=seats
), metrics as (
 select *,case when party then waves else good end points,good::numeric/total ratio from scores
), best as (
 select distinct on (roster) * from metrics
 order by roster,points desc,ratio desc,played,room_id
), ranked as (
 select *,rank() over(order by points desc,ratio desc) place from best
), shown as (
 select *,row_number() over(order by place,played,room_id) pos from ranked
)
select coalesce(jsonb_agg(jsonb_build_object(
 'rank',place,'name',case when party then left(members->0->>'name',6)||' 팀' else members->0->>'name' end,
 'members',members,'score',points,'waves',waves,'correct',good,'attempts',total,
 'accuracy',round(100*ratio,1),'mine',case when focus is null then mine else room_id=focus end
) order by pos),'[]'::jsonb)
from shown where pos<=case when focus is null then 100 else 4 end
 or (focus is null and pos=(select min(pos) from shown where mine));
$function$
