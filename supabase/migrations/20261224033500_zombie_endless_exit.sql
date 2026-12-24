CREATE OR REPLACE FUNCTION public.dragon_save(rid uuid, rev integer, doc jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 prev jsonb; usr uuid; i int; p jsonb; amt int; pts int; lx int; lp int;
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
   insert into public.zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat)
   select rid,(v->>'uid')::uuid,today,
      greatest((prev#>>'{z,cleared}')::int,
        case when prev#>>'{z,phase}'='fight' and prev#>>'{z,rem}'='0'
             then (prev#>>'{z,w}')::int+1 else 0 end),
      left(prev#>>'{players,0,name}',6)||' 팀',prev->>'source',jsonb_array_length(prev->'players'),
      (v->>'g')::int,(v->>'n')::int,v->>'image',ord-1
   from jsonb_array_elements(prev->'players') with ordinality as roster(v,ord)
   where (v->>'n')::int>0 and not coalesce((v->>'out')::boolean,false)
     and (doc->>'stage'='closed' or doc->'players'->(ord::int-1)->>'out'='true')
   on conflict (room_id,player) do nothing;
 end if;
 if doc->>'stage'='result' then
  n:=jsonb_array_length(doc->'log');lvl:=(doc->>'level')::int;won:=(doc->>'win')::boolean;

  for i in select ordinality-1 from jsonb_array_elements(doc->'players') with ordinality order by value->>'uid' loop
   p:=doc->'players'->i;
   usr:=(p->>'uid')::uuid;
   g:=(p->>'good')::int;amt:=0;pts:=0;
   if not coalesce((p->>'out')::boolean,false) and n>0 then
    perform pg_advisory_xact_lock(hashtextextended(usr::text,271));
    select greatest(0,600-coalesce(sum(xp),0)),greatest(0,40-coalesce(sum(points),0)) into lx,lp from dragon_rewards where user_id=usr and day=today;
    if doc->'settings'->>'kind'='school' then
     select w.id into book from word_sets w join profiles f on f.id=usr where w.enabled and ranking_category_from_name(w.name)=coalesce(ranking_grade_group(f.base_grade,f.base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date),'middle') order by w.name,w.id limit 1;
    else book:=(doc->>'source')::uuid;end if;
    qualified:=won and g*2>=n;
    amt:=least(lx,case when qualified then (array[50,80,120,180])[lvl+1]*(doc->>'N')::int/10 else 2*g end);
    pts:=least(lp,case when qualified then (array[3,5,8,12])[lvl+1]*(doc->>'N')::int/10 else 0 end);
    insert into dragon_rewards values(rid,usr,today,amt,pts);
    perform public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',coalesce(doc->'settings'->>'mode','engToKor'),'start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','dragon','settings',doc->'settings','title',doc->>'title','roomId',rid)),'[]',amt,'dragon:'||rid||':'||usr);
   end if;
   doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts,'badges','[]'::jsonb));
  end loop;
 end if;
 update dragon_rooms set host=case when doc->>'stage'='room' then (doc->'players'->0->>'uid')::uuid else host end,state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$function$
;

-- Only credit waves cleared together to the full roster.
CREATE OR REPLACE FUNCTION public.zombie_ladder(actor uuid, book_id text, seats integer, party boolean, weekly boolean, focus uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
with eligible as (
 select r.*,jsonb_build_object('name',p.display_name,'image',r.emblem,'correct',r.correct,'attempts',r.attempts,'me',r.player=actor) member
 from public.zombie_runs r join public.profiles p on p.id=r.player
 where r.source_id=book_id and r.party_size=seats and r.attempts>0 and p.enabled and p.role='student'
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
;

