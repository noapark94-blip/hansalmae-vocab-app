-- Preserve historical grade/threshold without guessing old grades.
alter table public.exam_assignments add column if not exists assigned_grade text;
alter table public.exam_assignments add column if not exists passing_score_snapshot integer;
alter table public.exam_assignments add column if not exists retake_requested_at timestamptz;

create or replace function public.snapshot_exam_assignment()
returns trigger language plpgsql set search_path=public as $$
begin
  select base_grade into new.assigned_grade from public.profiles where id=new.user_id;
  select passing_score into new.passing_score_snapshot from public.teacher_exams where id=new.exam_id;
  return new;
end; $$;
revoke all on function public.snapshot_exam_assignment() from public, anon, authenticated;
create trigger snapshot_exam_assignment_before_insert before insert on public.exam_assignments
for each row execute function public.snapshot_exam_assignment();

-- Runs inside the existing atomic submission transaction, including old app clients.
create or replace function public.snapshot_teacher_result()
returns trigger language plpgsql set search_path=public as $$
declare cutoff integer; school_grade text;
begin
  if new.teacher_exam_id is not null then
    select passing_score into cutoff from public.teacher_exams where id=new.teacher_exam_id;
    select base_grade into school_grade from public.profiles where id=new.user_id;
    new.raw_result := coalesce(new.raw_result,'{}'::jsonb) || jsonb_build_object(
      'passingScore',cutoff,'studentGrade',school_grade,'passed',new.score>=cutoff);
  end if;
  return new;
end; $$;
revoke all on function public.snapshot_teacher_result() from public, anon, authenticated;
create trigger snapshot_teacher_result_before_insert before insert on public.test_results
for each row execute function public.snapshot_teacher_result();

create index if not exists test_results_teacher_history_idx
on public.test_results(teacher_exam_id,user_id,submitted_at,id) where teacher_exam_id is not null;

-- Staff authorization is required by the API; this RPC is service-role only.
create or replace function public.request_exam_record_retakes(p_exam_id uuid,p_user_ids uuid[],p_deadline timestamptz default null)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare exam_row record; targets uuid[]; n integer;
begin
  if coalesce(cardinality(p_user_ids),0)=0 or cardinality(p_user_ids)>500 then raise exception '재시험 대상 학생을 선택해주세요.'; end if;
  perform 1 from public.exam_assignments where exam_id=p_exam_id and user_id=any(p_user_ids) order by user_id for update;
  select * into exam_row from public.teacher_exams where id=p_exam_id for update;
  if not found or exam_row.status<>'active' then raise exception '진행 중인 시험만 재시험을 지정할 수 있습니다.'; end if;
  if p_deadline is not null and (p_deadline<=clock_timestamp() or p_deadline<=exam_row.starts_at) then raise exception '새 마감일은 현재 및 시작 시각 이후여야 합니다.'; end if;
  if p_deadline is null and exam_row.ends_at<clock_timestamp() then raise exception '마감된 시험입니다. 새 마감일을 지정해주세요.'; end if;
  select array_agg(user_id) into targets from public.exam_assignments
    where exam_id=p_exam_id and user_id=any(p_user_ids) and status='completed' and attempt>0;
  n:=coalesce(cardinality(targets),0);
  if n=0 then return jsonb_build_object('success',true,'count',0); end if;
  if p_deadline is not null then update public.teacher_exams set ends_at=p_deadline where id=p_exam_id; end if;
  update public.exam_assignments set status='assigned',completed_at=null,teacher_confirmed=false,retake_requested_at=clock_timestamp()
    where exam_id=p_exam_id and user_id=any(targets);
  delete from public.exam_progress where user_id=any(targets) and scope_key='teacher:'||p_exam_id::text;
  insert into public.notifications(user_id,exam_id,type,title,body)
    select u,p_exam_id,'retake','재시험이 요청되었습니다',exam_row.title||' 시험을 다시 응시해주세요.' from unnest(targets) u;
  return jsonb_build_object('success',true,'count',n);
end; $$;
revoke all on function public.request_exam_record_retakes(uuid,uuid[],timestamptz) from public,anon,authenticated;
grant execute on function public.request_exam_record_retakes(uuid,uuid[],timestamptz) to service_role;
