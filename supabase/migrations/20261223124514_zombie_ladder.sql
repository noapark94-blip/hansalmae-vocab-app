alter table public.zombie_runs
 add column source_id text,
 add column party_size smallint check (party_size between 2 and 4),
 add column correct integer,
 add column attempts integer,
 add column emblem text,
 add column seat smallint,
 add constraint zombie_counts check (attempts > 0 and correct between 0 and attempts);
create index zombie_ladder on public.zombie_runs(source_id,party_size,day desc);

-- One eligible run per student or unordered roster. Only return display data.
create function public.zombie_ladder(actor uuid,book_id text,seats int,party boolean,weekly boolean,focus uuid default null)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
with eligible as (
 select r.*,jsonb_build_object('name',p.display_name,'image',r.emblem,'correct',r.correct,'attempts',r.attempts,'me',r.player=actor) member
 from public.zombie_runs r join public.profiles p on p.id=r.player
 where r.source_id=book_id and r.party_size=seats and r.attempts>0 and p.enabled and p.role='student'
 and (not weekly or r.day>=date_trunc('week',now() at time zone 'Asia/Seoul')::date)
), scores as (
 select room_id,array_agg(player order by player) roster,max(waves) waves,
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
$$;
revoke execute on function public.zombie_ladder(uuid,text,int,boolean,boolean,uuid) from public,anon,authenticated;
grant execute on function public.zombie_ladder(uuid,text,int,boolean,boolean,uuid) to service_role;

create or replace function public.zombie_save(rid uuid,rev integer,doc jsonb,deck jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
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
    select coalesce(max(r.waves),0) into oldbest from zombie_runs r where player=usr and r.source_id=doc->>'source' and r.party_size=jsonb_array_length(doc->'players');
    select coalesce(jsonb_agg(v order by v),'[]') into medals from unnest(array[10,20,30,50]) v where v<=waves;
    insert into zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat)
    values(rid,usr,today,waves,teamname,doc->>'source',jsonb_array_length(doc->'players'),g,n,p->>'image',i);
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
   perform public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',doc->'settings'->>'mode','start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','zombie','settings',doc->'settings','waves',waves,'title',doc->>'title','roomId',rid)),'[]',amt,'zombie:'||rid||':'||usr);
  end if;
  doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts));
 end loop;
 if endless then
  board:=public.zombie_ladder(null,doc->>'source',jsonb_array_length(doc->'players'),true,true,rid);
  doc:=jsonb_set(doc,'{board}',board);
 end if;
 update dragon_rooms set state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$$;
revoke execute on function public.zombie_save(uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.zombie_save(uuid,integer,jsonb,jsonb) to service_role;
