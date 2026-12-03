begin;
do $$
declare teacher_id uuid; fixture_student uuid; fixture_exam uuid:=gen_random_uuid(); fixture_test uuid:=gen_random_uuid(); cutoff integer; snapshot_grade text; result jsonb;
begin
  select id into teacher_id from public.profiles where role in ('teacher','admin') limit 1;
  select id into fixture_student from public.profiles where role='student' and enabled limit 1;
  if teacher_id is null or fixture_student is null then raise exception 'Test needs existing teacher/student profiles'; end if;
  insert into public.teacher_exams(id,title,source_type,question_count,question_type,target_type,passing_score,allow_retake,status,created_by,ends_at)
  values(fixture_exam,'transaction-only ledger verification','DB',10,'engToKor','학생선택',80,false,'active',teacher_id,now()-interval '1 day');
  insert into public.exam_assignments(exam_id,user_id,status,attempt,highest_score) values(fixture_exam,fixture_student,'completed',1,60);
  select passing_score_snapshot,assigned_grade into cutoff,snapshot_grade from public.exam_assignments a where a.exam_id=fixture_exam;
  if cutoff<>80 then raise exception 'assignment cutoff snapshot mismatch'; end if;
  if snapshot_grade is distinct from (select public.profile_school_grade(base_grade,base_year) from public.profiles where id=fixture_student) then raise exception 'grade snapshot mismatch'; end if;
  insert into public.test_results(id,user_id,teacher_exam_id,test_kind,score,attempt,raw_result)
    values(fixture_test,fixture_student,fixture_exam,'teacher',60,1,'{"details":[{"english":"test","isCorrect":false}]}'::jsonb);
  select raw_result into result from public.test_results where id=fixture_test;
  if (result->>'passingScore')::integer<>80 or (result->>'passed')::boolean or jsonb_array_length(result->'details')<>1 then raise exception 'result snapshot mismatch'; end if;
  begin
    perform public.request_exam_record_retakes(fixture_exam,array[fixture_student],null);
    raise exception 'expired exam incorrectly accepted';
  exception when others then
    if sqlerrm not like '마감된 시험%' then raise; end if;
  end;
  select public.request_exam_record_retakes(fixture_exam,array[fixture_student],now()+interval '1 day') into result;
  if (result->>'count')::integer<>1 then raise exception 'retake count mismatch'; end if;
  if not exists(select 1 from public.test_results where id=fixture_test) then raise exception 'lost result'; end if;
  if not exists(select 1 from public.exam_assignments a where a.exam_id=fixture_exam and attempt=1 and highest_score=60 and status='assigned' and retake_requested_at is not null) then raise exception 'retake state mismatch'; end if;
  select public.request_exam_record_retakes(fixture_exam,array[fixture_student],null) into result;
  if (result->>'count')::integer<>0 then raise exception 'duplicate retake'; end if;
  if (select count(*) from public.notifications n where n.exam_id=fixture_exam)<>1 then raise exception 'duplicate notification'; end if;
  if has_function_privilege('authenticated','public.request_exam_record_retakes(uuid,uuid[],timestamptz)','execute') or has_function_privilege('anon','public.teacher_record_exam_page(text,timestamptz,timestamptz,integer)','execute') then raise exception 'public access'; end if;
end $$;
select 'PASS snapshots, history retention, expired/reopened retakes, duplicate prevention and authorization (rolled back)' as verification;
rollback;
