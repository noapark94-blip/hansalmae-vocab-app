create table vocab_guard.study_hits(
 uid uuid references public.profiles(id) on delete cascade, day date, word text, hits int not null, primary key(uid,day,word)
);
create table vocab_guard.study_budget(
 uid uuid references public.profiles(id) on delete cascade, day date, x int default 0, p int default 0, primary key(uid,day)
);
create table vocab_guard.endless_bonus(
 uid uuid references public.profiles(id) on delete cascade, day date, primary key(uid,day)
);
revoke all on vocab_guard.study_hits,vocab_guard.study_budget,vocab_guard.endless_bonus from public,anon,authenticated;

create function public.game_budget(p_actor uuid) returns jsonb language sql volatile security definer set search_path=public,pg_temp as $$
 with d as (select (now() at time zone 'Asia/Seoul')::date today)
 select jsonb_build_object('xpRemaining',greatest(0,400-coalesce(sum(xp),0)),'pointsRemaining',greatest(0,30-coalesce(sum(points),0))) from (
 select xp,points from battle_rewards,d where user_id=p_actor and reward_day=today
 union all select xp,points from battle_room_rewards,d where user_id=p_actor and reward_day=today
 union all select xp,points from dragon_rewards,d where user_id=p_actor and day=today
 ) games
$$;
revoke all on function public.game_budget(uuid) from public,anon,authenticated;
grant execute on function public.game_budget(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.save_student_test_result_atomic(p_user_id uuid, p_test_id uuid, p_result jsonb, p_wrongs jsonb DEFAULT '[]'::jsonb, p_earned_xp integer DEFAULT 0, p_payout_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w jsonb; actual int; today date:=(now() at time zone 'Asia/Seoul')::date;
  dx int; dp int; carry_x int; carry_p int; remaining int; bonus int; info jsonb;
  total_xp_value integer;
  level_row record;
  saved_wrong_count integer := 0;
begin
  if p_user_id is null or p_test_id is null then
    raise exception '시험 저장 정보가 올바르지 않습니다.';
  end if;

  if p_result->>'test_kind'='free' and jsonb_typeof(p_result->'correct_words')='array' then
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,193));
    perform pg_advisory_xact_lock(hashtextextended(p_test_id::text,194));
    if exists(select 1 from public.test_results where id=p_test_id) then
      return jsonb_build_object('duplicated',true,'awarded_points',0,'awarded_xp',0,'saved_wrong_count',0,'total_xp',coalesce((select total_xp from public.student_experience where user_id=p_user_id),0));
    end if;
    if jsonb_array_length(p_result->'correct_words')<>(p_result->>'correct_count')::int then raise exception '채점 정보 불일치'; end if;
    insert into vocab_guard.study_budget(uid,day) values(p_user_id,today) on conflict do nothing;
    select x,p into carry_x,carry_p from vocab_guard.study_budget where uid=p_user_id and day=today for update;
    with words as (
      select lower(btrim(normalize(v,NFKC))) word,count(*)::int added
      from jsonb_array_elements_text(p_result->'correct_words') a(v) group by 1
    ), updated as (
      insert into vocab_guard.study_hits as h(uid,day,word,hits)
      select p_user_id,today,word,added from words
      on conflict(uid,day,word) do update set hits=h.hits+excluded.hits returning word,hits
    ), earned as (
      select word,i from updated join words using(word) cross join lateral generate_series(hits-added+1,hits) i
    )
    select coalesce(sum(case i when 1 then 10 when 2 then 7 when 3 then 4 else 2 end),0),
           coalesce(sum(case i when 1 then 10 when 2 then 5 when 3 then 2 else 0 end),0),
           count(*) filter(where i=1 and exists (
             select 1 from public.wrong_words ww where ww.user_id=p_user_id and not ww.mastered
             and ww.last_wrong_at>=((today-1)::timestamp at time zone 'Asia/Seoul')
             and ww.last_wrong_at<(today::timestamp at time zone 'Asia/Seoul')
             and lower(btrim(normalize(ww.word,NFKC)))=earned.word))
      into dx,dp,bonus from earned;
    select greatest(0,300-coalesce(sum(t.points),0)) into remaining from public.test_results t
      where user_id=p_user_id and test_kind='free' and taken_at>=(today::timestamp at time zone 'Asia/Seoul')
      and taken_at<((today+1)::timestamp at time zone 'Asia/Seoul');
    p_earned_xp:=(dx+carry_x)/10+bonus;
    p_result:=jsonb_set(p_result,'{points}',to_jsonb(least(remaining,(dp+carry_p)/10)));
    update vocab_guard.study_budget set x=(dx+carry_x)%10,p=(dp+carry_p)%10 where uid=p_user_id and day=today;
    info:=jsonb_build_object('reviewBonus',bonus,'repeated',dx<10*(p_result->>'correct_count')::int);
  end if;

  insert into public.test_results(
    id,user_id,test_kind,teacher_exam_id,word_set_id,start_day,end_day,
    question_type,question_count,correct_count,score,grade,points,attempt,raw_result
  ) values (
    p_test_id,p_user_id,
    coalesce(nullif(p_result->>'test_kind',''),'free'),
    nullif(p_result->>'teacher_exam_id','')::uuid,
    nullif(p_result->>'word_set_id','')::uuid,
    nullif(p_result->>'start_day','')::integer,
    nullif(p_result->>'end_day','')::integer,
    coalesce(p_result->>'question_type',''),
    coalesce((p_result->>'question_count')::integer,0),
    coalesce((p_result->>'correct_count')::integer,0),
    coalesce((p_result->>'score')::numeric,0),
    coalesce(p_result->>'grade',''),
    coalesce((p_result->>'points')::integer,0),
    coalesce((p_result->>'attempt')::integer,1),
    coalesce(p_result->'raw_result','{}'::jsonb)
  ) on conflict(id) do nothing returning points into actual;

  if not found then
    if info is not null then raise exception '동시 제출을 확인했습니다. 다시 저장해주세요.'; end if;
    select total_xp into total_xp_value
    from public.student_experience where user_id=p_user_id;
    return jsonb_build_object(
      'duplicated',true,
      'total_xp',coalesce(total_xp_value,0),
      'saved_wrong_count',0
    );
  end if;

  for w in select value from jsonb_array_elements(coalesce(p_wrongs,'[]'::jsonb))
  loop
    update public.wrong_words set
      meaning=coalesce(w->>'meaning',''),
      example=coalesce(w->>'example',''),
      translation=coalesce(w->>'translation',''),
      wrong_count=wrong_count+1,
      last_wrong_at=now(),
      mastered=false
    where user_id=p_user_id
      and word_set_id is not distinct from nullif(w->>'word_set_id','')::uuid
      and day is not distinct from nullif(w->>'day','')::integer
      and word=coalesce(w->>'word','');

    if not found then
      insert into public.wrong_words(
        user_id,word_set_id,day,word,meaning,example,translation
      ) values (
        p_user_id,
        nullif(w->>'word_set_id','')::uuid,
        nullif(w->>'day','')::integer,
        coalesce(w->>'word',''),
        coalesce(w->>'meaning',''),
        coalesce(w->>'example',''),
        coalesce(w->>'translation','')
      );
    end if;
    saved_wrong_count := saved_wrong_count + 1;
  end loop;

  insert into public.student_experience(user_id)
  values(p_user_id) on conflict(user_id) do nothing;

  select total_xp into total_xp_value
  from public.student_experience
  where user_id=p_user_id for update;

  if p_payout_key is not null and not exists(
    select 1 from public.experience_logs where payout_key=p_payout_key
  ) then
    total_xp_value := coalesce(total_xp_value,0)+greatest(coalesce(p_earned_xp,0),0);
    select level,title into level_row
    from public.level_settings
    where required_xp<=total_xp_value
    order by required_xp desc limit 1;

    update public.student_experience set
      total_xp=total_xp_value,
      level=coalesce(level_row.level,1),
      title=coalesce(level_row.title,'단어병아리'),
      last_earned_at=now(),
      updated_at=now()
    where user_id=p_user_id;

    insert into public.experience_logs(
      user_id,test_kind,test_id,question_count,score,base_xp,
      repeat_rate,earned_xp,total_after,payout_key
    ) values (
      p_user_id,p_result->>'test_kind',p_test_id,
      coalesce((p_result->>'question_count')::integer,0),
      coalesce((p_result->>'score')::numeric,0),
      greatest(coalesce(p_earned_xp,0),0),1,
      greatest(coalesce(p_earned_xp,0),0),total_xp_value,p_payout_key
    );
  end if;

  return jsonb_build_object(
    'duplicated',false,'awarded_points',actual,'awarded_xp',p_earned_xp,
    'reward_info',info||jsonb_build_object('remaining',remaining-actual),
    'total_xp',coalesce(total_xp_value,0),
    'saved_wrong_count',saved_wrong_count
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.submit_teacher_exam_atomic(p_user_id uuid, p_exam_id uuid, p_test_id uuid, p_result jsonb, p_wrongs jsonb DEFAULT '[]'::jsonb, p_base_xp integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  assignment_row record;
  exam_row record;
  first_completion boolean;
  next_attempt integer;
  awarded_xp integer;
  awarded_points integer;
  is_school_assessment boolean;
  adjusted_result jsonb;
  saved_result jsonb;
  good int:=(p_result->>'correct_count')::int; total int:=(p_result->>'question_count')::int; prior_best int;
  prior public.test_results%rowtype;
begin
  select attempt, highest_score, status
    into assignment_row
  from public.exam_assignments
  where user_id = p_user_id and exam_id = p_exam_id
  for update;

  if not found then
    raise exception '배정되지 않은 시험입니다.';
  end if;

  select * into prior from public.test_results where id=p_test_id;
  if found then
    if prior.user_id<>p_user_id or prior.teacher_exam_id is distinct from p_exam_id then raise exception '시험 저장 번호가 올바르지 않습니다.'; end if;
    return jsonb_build_object('duplicated',true,'attempt',prior.attempt,'awarded_xp',0,'awarded_points',0,'first_completion',false);
  end if;

  select allow_retake, award_points, source_type, status, starts_at, ends_at
    into exam_row
  from public.teacher_exams
  where id = p_exam_id for share;

  if not found then
    raise exception '시험을 찾을 수 없습니다.';
  end if;

  if exam_row.status in ('cancelled','closed') then raise exception '종료되거나 취소된 시험입니다.'; end if;
  if exam_row.starts_at>clock_timestamp() then raise exception '아직 응시 시간이 아닙니다.'; end if;
  if exam_row.ends_at<clock_timestamp() then raise exception '응시 기간이 끝났습니다.'; end if;
  if assignment_row.status='completed' and not coalesce(exam_row.allow_retake,false) then raise exception '이미 응시를 완료한 시험입니다.'; end if;
  if coalesce((p_result->>'attempt')::integer,0)<>coalesce(assignment_row.attempt,0)+1 then raise exception '이미 제출되었거나 응시 정보가 변경되었습니다. 시험 목록을 다시 열어주세요.'; end if;

  is_school_assessment := coalesce(exam_row.source_type, '') = '수행평가';

  first_completion := not exists (
    select 1
    from public.test_results
    where user_id = p_user_id
      and teacher_exam_id = p_exam_id
      and test_kind in ('teacher', 'school_assessment')
  );

  next_attempt := coalesce(assignment_row.attempt, 0) + 1;

  select coalesce(max(correct_count),0) into prior_best from public.test_results
    where user_id=p_user_id and teacher_exam_id=p_exam_id and test_kind in ('teacher','school_assessment');
  awarded_xp:=case
    when is_school_assessment then case when first_completion then greatest(0,p_base_xp) else 0 end
    when first_completion then round(good*2*case when good=total then 1.2 when good*10>=9*total then 1.1 else 1 end)
    else greatest(0,good-prior_best) end;
  awarded_points:=case when first_completion and not is_school_assessment and coalesce(exam_row.award_points,true)
    then floor(good*1.5) else 0 end;

  adjusted_result := jsonb_set(
    jsonb_set(
      jsonb_set(
        coalesce(p_result, '{}'::jsonb),
        '{attempt}', to_jsonb(next_attempt), true
      ),
      '{points}', to_jsonb(awarded_points), true
    ),
    '{test_kind}',
    to_jsonb(case when is_school_assessment then 'school_assessment' else 'teacher' end),
    true
  );

  select public.save_student_test_result_atomic(
    p_user_id,
    p_test_id,
    adjusted_result,
    coalesce(p_wrongs, '[]'::jsonb),
    awarded_xp,
    case when first_completion
      then case
        when is_school_assessment
          then 'school_assessment:' || p_user_id::text || ':' || p_exam_id::text || ':first'
        else 'teacher:' || p_user_id::text || ':' || p_exam_id::text || ':first'
      end
      when awarded_xp>0 then 'teacher:improve:'||p_test_id::text else null
    end
  ) into saved_result;

  if (saved_result->>'duplicated')::boolean then raise exception '이미 제출된 시험입니다.';end if;
  awarded_points:=(saved_result->>'awarded_points')::int;
  if is_school_assessment then
    update public.test_results
    set test_kind = 'school_assessment',
        status = 'school_assessment',
        points = 0
    where id = p_test_id
      and user_id = p_user_id;
  end if;

  update public.exam_assignments
  set status = 'completed',
      attempt = next_attempt,
      highest_score = greatest(
        coalesce(highest_score, 0),
        coalesce((adjusted_result->>'score')::numeric, 0)
      ),
      completed_at = now()
  where user_id = p_user_id and exam_id = p_exam_id;

  delete from public.exam_progress
  where user_id = p_user_id and scope_key = 'teacher:' || p_exam_id::text;

  update public.notifications
  set read_at = coalesce(read_at, now())
  where user_id = p_user_id and exam_id = p_exam_id;

  return coalesce(saved_result, '{}'::jsonb) || jsonb_build_object(
    'first_completion', first_completion,
    'attempt', next_attempt,
    'awarded_xp', awarded_xp,
    'awarded_points', awarded_points,
    'school_assessment', is_school_assessment
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.battle_room_settle(p_room uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare budget jsonb; detail jsonb; run int; best int; idx int; mvp int; point_count int; r battle_rooms;m record;allowed integer;correct integer;pts integer;xp integer;n integer;top_score integer;top_ms integer;set_id uuid;opponents uuid[];group_name text;place integer;pair_left integer;
begin
 select * into r from battle_rooms where id=p_room for update;
 if r.status<>'finished' then return;end if;n:=jsonb_array_length(r.questions);
 for m in select * from battle_room_members where room_id=r.id order by user_id loop
  perform pg_advisory_xact_lock(hashtextextended(m.user_id::text,192));
 end loop;
 select score,case when r.sync_enabled then (elapsed_ms/500)*500 else elapsed_ms end into top_score,top_ms from battle_room_members where room_id=r.id and left_at is null order by score desc,elapsed_ms limit 1;
 for m in select * from battle_room_members where room_id=r.id order by user_id loop
  if exists(select 1 from battle_room_rewards where room_id=r.id and user_id=m.user_id) then continue;end if;
  select array_agg(user_id) into opponents from battle_room_members where room_id=r.id and user_id<>m.user_id;
  select min((battle_reward_allowance(m.user_id,u)->>'pairRemaining')::integer) into pair_left from unnest(opponents)u;
  allowed:=least(n,(battle_reward_allowance(m.user_id)->>'remaining')::integer);
  if r.solo_mode or m.left_at is not null or r.reason is not null or pair_left=0 then allowed:=0;end if;
  point_count:=allowed;
  if allowed>0 and r.settings->>'game'='castle' and not r.solo_mode
     and not coalesce((r.castle->>'forfeit')::boolean,false)
     and (r.castle->>'blue'='0' or r.castle->>'red'='0') and n<(r.settings->>'count')::int then
    -- Charge the same daily quota used for points. XP and test history use actual questions.
    point_count:=least((r.settings->>'count')::int,(battle_reward_allowance(m.user_id)->>'remaining')::int);
  end if;
  select count(*) into correct from jsonb_array_elements(r.questions) with ordinality q(v,i) where i<=allowed and r.answers->((i-1)::text||':'||m.user_id::text)->>'choice'=v->>'correctId';
  select count(*)+1 into place from battle_room_members where room_id=r.id and left_at is null and (score>m.score or(score=m.score and (case when r.sync_enabled then elapsed_ms/500 else elapsed_ms end)<(case when r.sync_enabled then m.elapsed_ms/500 else m.elapsed_ms end)));
  pts:=floor((case when m.score=top_score and (case when r.sync_enabled then (m.elapsed_ms/500)*500 else m.elapsed_ms end)=top_ms then 5 when place=2 then 3 else 1 end)*allowed/10.0);xp:=0; detail:=null;
  
  if r.settings->>'game'='castle' then
    place:=case when r.castle->>'tiebreakWinner' in ('blue','red')
      then case when m.side=r.castle->>'tiebreakWinner' then 1 else 2 end
      when r.castle->>'blue'=r.castle->>'red' then 0
      when (r.castle->>m.side)::int>least((r.castle->>'blue')::int,(r.castle->>'red')::int) then 1 else 2 end;
    pts:=floor((case place when 1 then 5 when 0 then 3 else 1 end)*point_count/10.0);
  end if;
  if allowed>0 then
   -- place now reflects either personal rank or the Castle outcome.
   if not coalesce(r.solo_mode,false) then
    run:=0; best:=0; mvp:=0;
    for idx in 0..(allowed-1) loop
     if r.answers->(idx::text||':'||m.user_id::text)->>'choice'=r.questions->idx->>'correctId' then
      run:=run+1; best:=greatest(best,run);
     else run:=0; end if;
    end loop;
    if r.settings->>'game'='castle' and m.score>0 and
       (r.castle->'stats'->(m.user_id::text)->>'points')::int =
        (select max((r.castle->'stats'->(b.user_id::text)->>'points')::int)
         from battle_room_members b where b.room_id=r.id and b.left_at is null and b.score>0)
    then mvp:=5; end if;
    detail:=jsonb_build_object(
     'base',allowed/2,'correct',correct*2,
     'rank',case when r.settings->>'game'='castle' then 0 when place=1 then 5 when place=2 then 2 else 0 end,
     'team',case when r.settings->>'game'='castle' then case place when 1 then 5 when 0 then 2 else 0 end else 0 end,
     'three',case when best>=3 then 2 else 0 end,
     'five',case when best>=5 then 3 else 0 end,
     'perfect',case when allowed=n and correct=n then 5 else 0 end,
     'mvp',mvp);
    select sum(value::int) into xp from jsonb_each_text(detail);
   end if;
   budget:=public.game_budget(m.user_id);
   xp:=least(xp,(budget->>'xpRemaining')::int);
   pts:=least(pts,(budget->>'pointsRemaining')::int);
   if r.settings->>'kind'='standard' then set_id:=(r.settings->>'source')::uuid;
   else
    select ranking_grade_group(base_grade,base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date) into group_name from profiles where id=m.user_id;
    select id into set_id from word_sets where enabled and ranking_category_from_name(name)=coalesce(group_name,'middle') order by name,id limit 1;
   end if;
   select (public.save_student_test_result_atomic(m.user_id,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',set_id,'question_type',r.settings->>'mode','start_day',r.settings->'start','end_day',r.settings->'end','question_count',allowed,'correct_count',correct,'score',round(correct*100.0/allowed),'grade',case when place=0 then 'DRAW' when place=1 then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','roomId',r.id,'title',r.title,'place',place)),'[]',xp,'room:'||r.id||':'||m.user_id)->>'awarded_points')::int into pts;
  end if;
  insert into battle_room_rewards(room_id,user_id,opponents,reward_day,eligible_count,points,xp,xp_detail) values(r.id,m.user_id,coalesce(opponents,'{}'),(now() at time zone 'Asia/Seoul')::date,point_count,pts,xp,detail);
 end loop;
end;$function$
;
CREATE OR REPLACE FUNCTION public.battle_settle_rewards(p_battle uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare b word_battles;u uuid;other_id uuid;day_value date:=(now() at time zone 'Asia/Seoul')::date;
 budget jsonb; idx int; best int; run int; n integer;graded integer;allowed integer;correct integer;points_value integer;xp_value integer;
 allowance jsonb;reason_value text;before_xp integer;after_xp integer;test_uuid uuid;set_uuid uuid;
 grade_group text;score_value numeric;natural_finish boolean;
begin
 select * into b from word_battles where id=p_battle for update;
 if b.id is null or b.status<>'finished' or not b.rewards_enabled then return;end if;
 -- Serialize daily caps for both participants; normal XP writes use the existing atomic row lock.
 for u in select id from (values(b.host),(b.guest)) users(id) order by id loop
  insert into student_experience(user_id) values(u) on conflict do nothing;
  perform pg_advisory_xact_lock(hashtextextended(u::text,192));
 end loop;
 n:=jsonb_array_length(b.questions);
 natural_finish:=b.reason is null and b.round=n-1 and b.reveal_until is not null;
 graded:=case when natural_finish then n else least(n,b.round+case when b.reveal_until is not null then 1 else 0 end) end;
 for u in select id from (values(b.host),(b.guest)) users(id) order by id loop
  if exists(select 1 from battle_rewards where battle_id=b.id and user_id=u) then continue;end if;
  other_id:=case when u=b.host then b.guest else b.host end;
  allowance:=battle_reward_allowance(u,other_id);
  allowed:=least(graded,(allowance->>'remaining')::integer);
  reason_value:='awarded';points_value:=0;xp_value:=0;test_uuid:=null;set_uuid:=null;
  if not natural_finish and b.winner is distinct from u then allowed:=0;reason_value:='forfeit';
  elsif (allowance->>'pairRemaining')::integer=0 then allowed:=0;reason_value:='pair_limit';
  elsif allowed=0 then reason_value:=case when graded=0 then 'no_rounds' else 'daily_limit' end;
  elsif not natural_finish then reason_value:='opponent_left';
  elsif allowed<n then reason_value:='partial';end if;
  select count(*)::integer into correct from jsonb_array_elements(b.questions) with ordinality q(v,ord)
   where ord<=allowed and b.answers->((ord-1)::text||':'||u::text)->>'choice'=v->>'correctId';
  xp_value:=correct*2;
  if natural_finish and allowed>0 then
   points_value:=floor((case when b.winner is null then 3 when b.winner=u then 5 else 1 end)*allowed/10.0)::integer;
   best:=0;run:=0;
   for idx in 0..allowed-1 loop
    if b.answers->(idx::text||':'||u::text)->>'choice'=b.questions->idx->>'correctId' then
     run:=run+1;best:=greatest(best,run);
    else run:=0;end if;
   end loop;
   xp_value:=xp_value+allowed/2+case when b.winner=u then 5 when b.winner is null then 2 else 0 end+
    case when best>=5 then 5 when best>=3 then 2 else 0 end+case when correct=n then 5 else 0 end;
  end if;
  budget:=public.game_budget(u);
  xp_value:=least(xp_value,(budget->>'xpRemaining')::int);
  points_value:=least(points_value,(budget->>'pointsRemaining')::int);
  select total_xp into before_xp from student_experience where user_id=u;
  after_xp:=before_xp;
  if points_value>0 or xp_value>0 then
   if b.settings->>'kind'='standard' then
    select id into set_uuid from word_sets where id=(b.settings->>'source')::uuid;
   else
    select ranking_grade_group(base_grade,base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date) into grade_group from profiles where id=u;
    select id into set_uuid from word_sets where enabled and ranking_category_from_name(name)=coalesce(grade_group,'middle') order by name,id limit 1;
   end if;
   if points_value>0 and set_uuid is null then raise exception '포인트를 합산할 단어장을 확인해주세요.';end if;
   test_uuid:=gen_random_uuid();
   score_value:=case when allowed>0 then round(correct*100.0/allowed) else 0 end;
   perform save_student_test_result_atomic(u,test_uuid,jsonb_build_object(
    'test_kind','battle','word_set_id',set_uuid,'question_type',b.settings->>'mode',
    'start_day',case when b.settings->>'kind'='standard' then b.settings->'start' else null end,
    'end_day',case when b.settings->>'kind'='standard' then b.settings->'end' else null end,
    'question_count',allowed,'correct_count',correct,'score',score_value,
    'grade',case when b.winner is null then 'DRAW' when b.winner=u then 'WIN' else 'LOSE' end,
    'points',points_value,'raw_result',jsonb_build_object('source','battle','battleId',b.id,'title',b.settings->>'title','rewardReason',reason_value)
   ),'[]',xp_value,'battle:'||b.id::text||':'||u::text);
   select total_xp into after_xp from student_experience where user_id=u;
   before_xp:=after_xp-xp_value;
  end if;
  insert into battle_rewards(battle_id,user_id,opponent_id,reward_day,eligible_count,correct_count,points,xp,total_before,total_after,reason,test_id)
   values(b.id,u,other_id,day_value,allowed,correct,points_value,xp_value,before_xp,after_xp,reason_value,test_uuid);
 end loop;
end;$function$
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
    perform pg_advisory_xact_lock(hashtextextended(usr::text,192));
    select (b->>'xpRemaining')::int,(b->>'pointsRemaining')::int into lx,lp from (select public.game_budget(usr) b) q;
    if doc->'settings'->>'kind'='school' then
     select w.id into book from word_sets w join profiles f on f.id=usr where w.enabled and ranking_category_from_name(w.name)=coalesce(ranking_grade_group(f.base_grade,f.base_year,date_trunc('month',now() at time zone 'Asia/Seoul')::date),'middle') order by w.name,w.id limit 1;
    else book:=(doc->>'source')::uuid;end if;
    qualified:=won and g*5>=n*3;
    pct:=case when jsonb_array_length(doc->'players')=1 then 100 else greatest(70,least(130,coalesce((p->>'raidPct')::int,100))) end;
    if qualified then
     amt:=round((array[45,75,120,180])[lvl+1]*pct/100.0);
     pts:=round((array[4,7,11,16])[lvl+1]*pct/100.0);
    else
     amt:=least(30,g);pts:=0;
    end if;
    capped:=amt>lx or pts>lp;
    amt:=least(lx,amt);pts:=least(lp,pts);
    select (public.save_student_test_result_atomic(usr,gen_random_uuid(),jsonb_build_object('test_kind','battle','word_set_id',book,'question_type',coalesce(doc->'settings'->>'mode','engToKor'),'start_day',doc->'fromDay','end_day',doc->'toDay','question_count',n,'correct_count',g,'score',round(100.0*g/n),'grade',case when won then 'WIN' else 'LOSE' end,'points',pts,'raw_result',jsonb_build_object('source','battle','game','dragon','settings',doc->'settings','title',doc->>'title','roomId',rid)),'[]',amt,'dragon:'||rid||':'||usr)->>'awarded_points')::int into pts;
    insert into dragon_rewards values(rid,usr,today,amt,pts);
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
    insert into zombie_runs(room_id,player,day,waves,team,source_id,party_size,correct,attempts,emblem,seat)
    values(rid,usr,today,waves,teamname,doc->>'source',jsonb_array_length(doc->'players'),g,n,p->>'image',i)
    on conflict(room_id,player) do update set waves=greatest(zombie_runs.waves,excluded.waves),correct=excluded.correct,attempts=excluded.attempts;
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
end;$function$
;
