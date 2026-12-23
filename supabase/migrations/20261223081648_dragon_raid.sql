create table public.dragon_rooms (
 id uuid primary key default gen_random_uuid(),
 host uuid not null references public.profiles(id) on delete cascade,
 version int not null default 1,
 state jsonb not null,
 updated_at timestamptz not null default now()
);
create index dragon_active on public.dragon_rooms(updated_at desc);
create table public.dragon_rewards(
 room_id uuid not null,user_id uuid not null references public.profiles(id) on delete cascade,
 day date not null,xp int not null,points int not null, primary key(room_id,user_id)
);
create index dragon_daily on public.dragon_rewards(user_id,day);
alter table public.dragon_rooms enable row level security;
alter table public.dragon_rewards enable row level security;
revoke all on public.dragon_rooms, public.dragon_rewards from public,anon,authenticated;
grant select on public.dragon_rooms to service_role;
create function public.dragon_save(rid uuid, rev int, doc jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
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
 if doc->>'stage'='result' then
  n:=jsonb_array_length(doc->'log');lvl:=(doc->>'level')::int;won:=(doc->>'win')::boolean;
  book:=(doc->>'source')::uuid;
  for i in select ordinality-1 from jsonb_array_elements(doc->'players') with ordinality order by value->>'uid' loop
   p:=doc->'players'->i;
   usr:=(p->>'uid')::uuid;
   g:=(p->>'good')::int;amt:=0;pts:=0;
   if not coalesce((p->>'out')::boolean,false) and n>0 then
    perform pg_advisory_xact_lock(hashtextextended(usr::text,271));
    select greatest(0,600-coalesce(sum(xp),0)),greatest(0,40-coalesce(sum(points),0)) into lx,lp from dragon_rewards where user_id=usr and day=today;
    qualified:=won and g*2>=n;
    amt:=least(lx,case when qualified then (array[50,80,120,180])[lvl+1]*(doc->>'N')::int/10 else 2*g end);
    pts:=least(lp,case when qualified then (array[3,5,8,12])[lvl+1]*(doc->>'N')::int/10 else 0 end);
    insert into dragon_rewards values(rid,usr,today,amt,pts);
    perform public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type','engToKor','start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','dragon','title',doc->>'title','roomId',rid)),'[]',amt,'dragon:'||rid||':'||usr);
   end if;
   doc:=jsonb_set(doc,array['players',i::text,'reward'],jsonb_build_object('xp',amt,'point',pts,'badges','[]'::jsonb));
  end loop;
 end if;
 update dragon_rooms set state=doc,version=rev+1,updated_at=now() where id=rid;
 return doc;
end;$$;
revoke all on function public.dragon_save(uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public.dragon_save(uuid,int,jsonb) to service_role;
