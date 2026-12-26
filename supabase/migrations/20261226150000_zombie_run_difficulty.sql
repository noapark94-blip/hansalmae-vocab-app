alter table public.zombie_runs add column difficulty smallint check (difficulty between 0 and 3);

-- Recover only unambiguous levels from saved games, without inferring from waves.
with history as (
 select raw_result->>'roomId' room, raw_result#>>'{settings,level}' lvl
 from public.test_results where test_kind='battle' and raw_result->>'game'='zombie'
 union all
 select id::text,state->>'level' from public.dragon_rooms where state#>>'{settings,game}'='zombie'
), known as (
 select room,min(lvl)::smallint difficulty from history
 where lvl in ('0','1','2','3') group by room having min(lvl)=max(lvl)
)
update public.zombie_runs r set difficulty=k.difficulty from known k
 where r.room_id::text=k.room and r.difficulty is null;

CREATE OR REPLACE FUNCTION public.zombie_save(rid uuid, rev integer, doc jsonb, deck jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 prev jsonb; usr uuid; i int; p jsonb; amt int; pts int; lx int; lp int;
 today date:=(now() at time zone 'Asia/Seoul')::date;
 n int; g int; won boolean; lvl int; book uuid; oldbest int; bonus int; capped boolean; medals jsonb;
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
  usr:=(p->>'uid')::uuid;n:=(p->>'n')::int;g:=(p->>'g')::int;amt:=0;pts:=0;bonus:=0;capped:=false;
  if not coalesce((p->>'out')::boolean,false) and n>0 then
   perform pg_advisory_xact_lock(hashtextextended(usr::text,192));
   if endless then
    select coalesce(max(r.waves),0) into oldbest from zombie_runs r where player=usr and r.room_id<>rid and r.source_id=doc->>'source' and r.party_size=jsonb_array_length(doc->'players');
    select coalesce(jsonb_agg(v order by v),'[]') into medals from unnest(array[10,20,30,50]) v where v<=waves;
    insert into zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat,difficulty)
    values(rid,usr,today,waves,teamname,doc->>'source',jsonb_array_length(doc->'players'),g,n,p->>'image',i,lvl)
    on conflict(room_id,player) do update set waves=greatest(zombie_runs.waves,excluded.waves),correct=excluded.correct,attempts=excluded.attempts,difficulty=excluded.difficulty;
    doc:=jsonb_set(doc,array['players',i::text,'record'],to_jsonb(oldbest));
    doc:=jsonb_set(doc,array['players',i::text,'badges'],medals);
   end if;
   select (b->>'xpRemaining')::int,(b->>'pointsRemaining')::int into lx,lp from (select public.game_budget(usr) b) q;
   if doc->'settings'->>'kind'='school' then
    select w.id into book from word_sets w join profiles f on f.id=usr where w.enabled and ranking_category_from_name(w.name)=coalesce(ranking_grade_group(f.base_grade,f.base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date),'middle') order by w.name,w.id limit 1;
   else book:=(doc->>'source')::uuid;end if;
   amt:=g*15;
   if g*2>=n and g>=greatest(1,waves) then
    if endless and waves>oldbest and lx>0 then
     insert into vocab_guard.endless_bonus values(usr,today) on conflict do nothing;
     if found then bonus:=20;end if;
    end if;
    amt:=amt+10*(waves*3+10*(waves/5)+case when won and not endless then 15+case when waves%5<>0 then 10 else 0 end else 0 end+bonus);
   end if;
   amt:=round(amt*(array[1,1.15,1.3,1.5])[lvl+1]/10.0);
   if (won or endless and waves>=5) and g*2>=n and g>=greatest(1,waves) then pts:=least(15,amt/12);end if;
   capped:=amt>least(lx,200) or pts>lp;
   amt:=least(lx,200,amt);pts:=least(lp,pts);
   select (public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',doc->'settings'->>'mode','start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when endless then '도전 종료' when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','zombie','settings',doc->'settings','waves',waves,'title',doc->>'title','roomId',rid)),'[]',amt,'zombie:'||rid||':'||usr)->>'awarded_points')::int into pts;
    insert into dragon_rewards values(rid,usr,today,amt,pts);
  end if;
  doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts,'capped',capped));
 end loop;
 if endless then
  board:=public.zombie_ladder(null,doc->>'source',jsonb_array_length(doc->'players'),true,true,rid);
  doc:=jsonb_set(doc,'{board}',board);
 end if;
 update dragon_rooms set state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$function$;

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
 select room_id,array_agg(player order by player) roster,min(waves) waves,min(difficulty) difficulty,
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
 'difficulty',difficulty,'members',members,'score',points,'waves',waves,'correct',good,'attempts',total,
 'accuracy',round(100*ratio,1),'mine',case when focus is null then mine else focused end,'played',played,'prior',prior,'selected',room_id=focus
) order by pos),'[]'::jsonb)
from shown where pos<=case when focus is null then 100 when exists(select 1 from shown where focused and pos>4) then 3 else 4 end
 or (focus is not null and focused) or (focus is null and pos=(select min(pos) from shown where mine));
$function$;
