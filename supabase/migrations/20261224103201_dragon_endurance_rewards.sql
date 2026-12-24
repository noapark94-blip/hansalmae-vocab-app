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
