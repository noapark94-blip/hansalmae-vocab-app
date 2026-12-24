alter table public.zombie_runs add column if not exists party_good integer, add column if not exists party_tries integer, add column if not exists recorded_at timestamptz;
alter table public.zombie_runs alter column recorded_at set default now();
CREATE OR REPLACE FUNCTION public.zombie_ladder(actor uuid, book_id text, seats integer, party boolean, weekly boolean, focus uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
with eligible as (
 select r.*,case when party then coalesce(r.party_good,r.correct) else r.correct end earned,case when party then coalesce(r.party_tries,r.attempts) else r.attempts end tried,jsonb_build_object('name',p.display_name,'image',r.emblem,'correct',case when party then coalesce(r.party_good,r.correct) else r.correct end,'attempts',case when party then coalesce(r.party_tries,r.attempts) else r.attempts end,'me',r.player=actor) member
 from public.zombie_runs r join public.profiles p on p.id=r.player
 where not exists (select 1 from vocab_guard.reviews v where v.run=r.room_id and v.uid=r.player and (v.decision='exclude' or (v.decision='pending' and v.risk>=80))) and r.source_id=book_id and r.party_size=seats and r.attempts>0 and p.enabled and p.role='student'
 and (not weekly or r.day>=date_trunc('week',now() at time zone 'Asia/Seoul')::date)
), scores as (
 select room_id,array_agg(player order by player) roster,min(waves) waves,
 sum(earned) good,sum(tried) total,jsonb_agg(member order by seat) members,
 bool_or(player=actor) mine,max(day) played
 from eligible
 group by room_id,case when not party then player end
 having not party or count(*)=seats
), metrics as (
 select *,bool_or(room_id=focus) over(partition by roster) focused,
 max(waves) filter(where room_id<>focus) over(partition by roster) prior,
 case when party then waves else good end points,good::numeric/total ratio from scores
), best as (
 select distinct on (roster) * from metrics
 order by roster,points desc,ratio desc,played,room_id
), ranked as (
 select *,rank() over(order by points desc,ratio desc) place from best
), shown as (
 select *,row_number() over(order by place,played,room_id) pos from ranked
)
select coalesce(jsonb_agg(jsonb_build_object(
 'rank',place,'name',(select string_agg(m->>'name',' · ' order by ord) from jsonb_array_elements(members) with ordinality a(m,ord)),
 'members',members,'score',points,'waves',waves,'correct',good,'attempts',total,
 'accuracy',round(100*ratio,1),'mine',case when focus is null then mine else focused end,'played',played,'prior',prior,'selected',room_id=focus
) order by pos),'[]'::jsonb)
from shown where pos<=case when focus is null then 100 when exists(select 1 from shown where focused and pos>4) then 3 else 4 end
 or (focus is not null and focused) or (focus is null and pos=(select min(pos) from shown where mine));
$function$
;
CREATE OR REPLACE FUNCTION public.dragon_save(rid uuid, rev integer, doc jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 pct int; capped boolean; prev jsonb; usr uuid; i int; p jsonb; amt int; pts int; lx int; lp int;
 today date:=(now() at time zone 'Asia/Seoul')::date;
 n int; g int; won boolean; qualified boolean; lvl int; book uuid;
begin
 if rev=0 then
  usr:=(doc->'players'->0->>'uid')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(usr::text,271));
  delete from dragon_rooms where updated_at<now()-interval '2 hours';
  if exists(select from dragon_rooms where host=usr and state->>'stage' in ('room','playing') and updated_at>now()-interval '8 minutes') then raise exception '진행 중인 방에 먼저 입장해주세요.';end if;
  insert into dragon_rooms(id,host,state) values(rid,usr,doc);
  return doc;
 end if;
 select state into prev from dragon_rooms where id=rid and version=rev for update;
 if not found then return null;end if;
 if prev->>'stage'='result' then return prev;end if;
 -- Retiring does not grant rewards. Only take the last committed gameplay
 -- snapshot, never counts or identities supplied in a leave request.
 if prev->>'stage'='playing' and prev#>>'{settings,game}'='zombie'
    and prev->>'N'='0' and doc->>'stage' in ('playing','closed')
    and doc->'players' @> '[{"out":true}]'::jsonb
    and prev->'players' is distinct from doc->'players' then
   insert into public.zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat,party_good,party_tries)
   select rid,(v->>'uid')::uuid,today,
      greatest((prev#>>'{z,cleared}')::int,
        case when prev#>>'{z,phase}'='fight' and prev#>>'{z,rem}'='0'
             then (prev#>>'{z,w}')::int+1 else 0 end),
      left(prev#>>'{players,0,name}',6)||' 팀',prev->>'source',jsonb_array_length(prev->'players'),
      (v->>'g')::int,(v->>'n')::int,v->>'image',ord-1,(v->>'g')::int,(v->>'n')::int
   from jsonb_array_elements(prev->'players') with ordinality as roster(v,ord)
   where (v->>'n')::int>0 and not coalesce((v->>'out')::boolean,false)
     and (doc->>'stage'='closed' or doc->'players'->(ord::int-1)->>'out'='true'
          or not exists (select 1 from jsonb_array_elements(prev->'players') x where coalesce((x->>'n')::int,0)=0 or coalesce((x->>'out')::boolean,false)))
   on conflict (room_id,player) do update set
   waves=greatest(zombie_runs.waves,excluded.waves),correct=excluded.correct,attempts=excluded.attempts
   where excluded.attempts>=zombie_runs.attempts;
 end if;
 if doc->>'stage'='result' then
  n:=jsonb_array_length(doc->'log');lvl:=(doc->>'level')::int;won:=(doc->>'win')::boolean;

  for i in select ordinality-1 from jsonb_array_elements(doc->'players') with ordinality order by value->>'uid' loop
   p:=doc->'players'->i;
   usr:=(p->>'uid')::uuid;
   g:=(p->>'good')::int;amt:=0;pts:=0;pct:=null;capped:=false;
   if not coalesce((p->>'out')::boolean,false) and n>0 then
    perform pg_advisory_xact_lock(hashtextextended(usr::text,271));
    select greatest(0,600-coalesce(sum(xp),0)),greatest(0,40-coalesce(sum(points),0)) into lx,lp from dragon_rewards where user_id=usr and day=today;
    if doc->'settings'->>'kind'='school' then
     select w.id into book from word_sets w join profiles f on f.id=usr where w.enabled and ranking_category_from_name(w.name)=coalesce(ranking_grade_group(f.base_grade,f.base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date),'middle') order by w.name,w.id limit 1;
    else book:=(doc->>'source')::uuid;end if;
    qualified:=won and g*2>=n;
    if doc#>>'{settings,game}'='dragon' and doc#>>'{settings,endless}'='true' then
     pct:=greatest(70,least(130,coalesce((p->>'raidPct')::int,100)));
     if qualified then
      amt:=round((array[100,160,240,360])[lvl+1]*pct/100.0);
      pts:=round((array[6,10,16,24])[lvl+1]*pct/100.0);
     else
      amt:=least(40,round(g*(2+lvl*0.5)*pct/100.0));pts:=0;
     end if;
     capped:=amt>lx or pts>lp;
     amt:=least(lx,amt);pts:=least(lp,pts);
    else
    amt:=least(lx,case when qualified then (array[50,80,120,180])[lvl+1]*(doc->>'N')::int/10 else 2*g end);
    pts:=least(lp,case when qualified then (array[3,5,8,12])[lvl+1]*(doc->>'N')::int/10 else 0 end);
    end if;
    insert into dragon_rewards values(rid,usr,today,amt,pts);
    perform public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',coalesce(doc->'settings'->>'mode','engToKor'),'start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','dragon','settings',doc->'settings','title',doc->>'title','roomId',rid)),'[]',amt,'dragon:'||rid||':'||usr);
   end if;
   doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts,'badges','[]'::jsonb)||case when pct is null then '{}'::jsonb else jsonb_build_object('pct',pct,'capped',capped) end);
  end loop;
 end if;
 update dragon_rooms set host=case when doc->>'stage'='room' then (doc->'players'->0->>'uid')::uuid else host end,state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$function$
;
CREATE OR REPLACE FUNCTION public.zombie_save(rid uuid, rev integer, doc jsonb, deck jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 prev jsonb; usr uuid; i int; p jsonb; amt int; pts int; lx int; lp int;
 today date:=(now() at time zone 'Asia/Seoul')::date;
 n int; g int; won boolean; lvl int; book uuid; oldbest int; medals jsonb;
 waves int:=(doc->'z'->>'cleared')::int; endless boolean:=(doc->>'N')::int=0;
 teamname text; board jsonb;
begin
 select state into prev from dragon_rooms where id=rid and version=rev for update;
 if not found then return null;end if;
 if prev->'settings'->>'game' is distinct from 'zombie' then raise exception '잘못된 방입니다.';end if;
 if prev->>'stage'='room' and doc->>'stage'='playing' then
  insert into zombie_pools values(rid,deck);
  return dragon_save(rid,rev,doc);
 end if;
 if prev->>'stage'<>'playing' or doc->>'stage'<>'result' then return null;end if;
 lvl:=(doc->>'level')::int;won:=(doc->>'win')::boolean;
 select left(value->>'name',6)||' 팀' into teamname from jsonb_array_elements(doc->'players') where not coalesce((value->>'out')::boolean,false) limit 1;
 for i in select ordinality-1 from jsonb_array_elements(doc->'players') with ordinality order by value->>'uid' loop
  p:=doc->'players'->i;
  usr:=(p->>'uid')::uuid;n:=(p->>'n')::int;g:=(p->>'g')::int;amt:=0;pts:=0;
  if not coalesce((p->>'out')::boolean,false) and n>0 then
   perform pg_advisory_xact_lock(hashtextextended(usr::text,271));
   if endless then
    select coalesce(max(r.waves),0) into oldbest from zombie_runs r where player=usr and r.room_id<>rid and r.source_id=doc->>'source' and r.party_size=jsonb_array_length(doc->'players');
    select coalesce(jsonb_agg(v order by v),'[]') into medals from unnest(array[10,20,30,50]) v where v<=waves;
    insert into zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat)
    values(rid,usr,today,waves,teamname,doc->>'source',jsonb_array_length(doc->'players'),g,n,p->>'image',i)
    on conflict(room_id,player) do update set waves=greatest(zombie_runs.waves,excluded.waves),correct=excluded.correct,attempts=excluded.attempts;
    doc:=jsonb_set(doc,array['players',i::text,'record'],to_jsonb(oldbest));
    doc:=jsonb_set(doc,array['players',i::text,'badges'],medals);
   end if;
   select greatest(0,600-coalesce(sum(xp),0)),greatest(0,40-coalesce(sum(points),0)) into lx,lp from dragon_rewards where user_id=usr and day=today;
   if doc->'settings'->>'kind'='school' then
    select w.id into book from word_sets w join profiles f on f.id=usr where w.enabled and ranking_category_from_name(w.name)=coalesce(ranking_grade_group(f.base_grade,f.base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date),'middle') order by w.name,w.id limit 1;
   else book:=(doc->>'source')::uuid;end if;
   if (won or endless and waves>=5) and g*2>=n and g>=waves then
    amt:=least(lx,(array[50,80,120,180])[lvl+1]*least(10,waves)/5);
    pts:=least(lp,(array[3,5,8,12])[lvl+1]*least(10,waves)/5);
   else amt:=least(lx,2*g,80);end if;
   insert into dragon_rewards values(rid,usr,today,amt,pts);
   perform public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',doc->'settings'->>'mode','start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when endless then '도전 종료' when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','zombie','settings',doc->'settings','waves',waves,'title',doc->>'title','roomId',rid)),'[]',amt,'zombie:'||rid||':'||usr);
  end if;
  doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts));
 end loop;
 if endless then
  board:=public.zombie_ladder(null,doc->>'source',jsonb_array_length(doc->'players'),true,true,rid);
  doc:=jsonb_set(doc,'{board}',board);
 end if;
 update dragon_rooms set state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$function$
;
create or replace function public.zombie_overview(actor uuid,book_id text,seats int,weekly boolean)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $overview$
with recent as (
 select r.* from zombie_runs r where r.player=actor and r.source_id=book_id and r.party_size=seats
 and (not weekly or r.day>=date_trunc('week',now() at time zone 'Asia/Seoul')::date)
 order by r.day desc,r.recorded_at desc nulls last,r.waves desc limit 1
), board as materialized (
 select zombie_ladder(actor,book_id,seats,true,weekly,null) rows
)
select jsonb_build_object('rows',board.rows,
 'other',case when board.rows='[]'::jsonb then
 array(select k from generate_series(1,4) k where k<>seats and jsonb_array_length(zombie_ladder(actor,book_id,k,true,weekly,null))>0) else '{}'::int[] end,
 'recent',(select jsonb_build_object('waves',r.waves,'correct',r.correct,'attempts',r.attempts,
 'participants',(select count(*) from zombie_runs z where z.room_id=r.room_id),
 'teamWaves',(select min(z.waves) from zombie_runs z where z.room_id=r.room_id),
 'state',case when exists(select 1 from vocab_guard.reviews v where v.run=r.room_id and (v.decision='exclude' or (v.decision='pending' and v.risk>=80))) then 'review'
 when (select count(*) from zombie_runs z join profiles p on p.id=z.player and p.enabled and p.role='student' where z.room_id=r.room_id)<seats then 'partial'
 else 'saved' end) from recent r)) from board;
$overview$;
revoke all on function public.zombie_overview(uuid,text,int,boolean) from public,anon,authenticated;
grant execute on function public.zombie_overview(uuid,text,int,boolean) to service_role;
create or replace function public.zombie_recent(actor uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $recent$
 select jsonb_build_object('source',source_id,'seats',party_size)
 from zombie_runs where player=actor order by day desc,recorded_at desc nulls last,waves desc limit 1
$recent$;
revoke all on function public.zombie_recent(uuid) from public,anon,authenticated;
grant execute on function public.zombie_recent(uuid) to service_role;
