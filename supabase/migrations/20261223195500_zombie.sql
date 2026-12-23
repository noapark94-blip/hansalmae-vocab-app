create table public.zombie_pools(
 id uuid primary key references public.dragon_rooms(id) on delete cascade,
 cards jsonb not null
);
create table public.zombie_runs(
 room_id uuid not null, player uuid not null references public.profiles(id) on delete cascade,
 day date not null, waves int not null, team text not null,
 primary key(room_id,player)
);
create index zombie_best on public.zombie_runs(player,waves desc);
create index zombie_week on public.zombie_runs(day,waves desc);
alter table public.zombie_pools enable row level security;
alter table public.zombie_runs enable row level security;
revoke all on public.zombie_runs,public.zombie_pools from public,anon,authenticated;
grant select on public.zombie_pools to service_role;
create function public.zombie_save(rid uuid,rev integer,doc jsonb,deck jsonb)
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
    select coalesce(max(r.waves),0) into oldbest from zombie_runs r where player=usr;
    select coalesce(jsonb_agg(v order by v),'[]') into medals from unnest(array[10,20,30,50]) v where v<=waves;
    insert into zombie_runs values(rid,usr,today,waves,teamname);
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
  select coalesce(jsonb_agg(jsonb_build_object('name',team,'score',score,'mine',room_id=rid) order by score desc,room_id),'[]') into board from
   (select distinct room_id,team,r.waves score from zombie_runs r where day>=date_trunc('week',today::timestamp)::date order by score desc,room_id limit 4) top4;
  doc:=jsonb_set(doc,'{board}',board);
 end if;
 update dragon_rooms set state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$$;
revoke execute on function public.zombie_save(uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.zombie_save(uuid,integer,jsonb,jsonb) to service_role;
