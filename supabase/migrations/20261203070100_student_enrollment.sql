alter table public.profiles add column withdrawn_at timestamptz;

-- Keep assignment snapshots even after removing a former student's active workload.
create table public.withdrawn_exam_assignments (
  id bigint generated always as identity primary key,
  withdrawn_at timestamptz not null default now(),
  assignment jsonb not null
);
alter table public.withdrawn_exam_assignments enable row level security;
revoke all on public.withdrawn_exam_assignments from public, anon, authenticated;

create function public.change_student_enrollment(p_student uuid, p_withdraw boolean)
returns void language plpgsql security invoker set search_path=public as $$
declare student public.profiles%rowtype;
begin
  select * into strict student from profiles where id=p_student and role='student' for update;
  if p_withdraw and student.withdrawn_at is null then
    if not student.enabled then raise exception '이미 비활성화된 계정입니다.'; end if;
    update profiles set enabled=false, withdrawn_at=now() where id=p_student;
    delete from student_active_sessions where user_id=p_student;
    with removed as (delete from exam_assignments where user_id=p_student returning *)
    insert into withdrawn_exam_assignments(assignment) select to_jsonb(removed) from removed;
    delete from exam_progress where user_id=p_student and scope_key like 'teacher:%';
    delete from notifications where user_id=p_student and exam_id is not null;
  elsif not p_withdraw and student.withdrawn_at is not null then
    update profiles set enabled=true, withdrawn_at=null where id=p_student;
  end if;
end; $$;
revoke all on function public.change_student_enrollment(uuid,boolean) from public,anon,authenticated;
grant execute on function public.change_student_enrollment(uuid,boolean) to service_role;

create function public.guard_student_assignment() returns trigger language plpgsql set search_path=public as $$
begin
  if not exists(select 1 from profiles where id=new.user_id and enabled and withdrawn_at is null for share) then
    raise exception '퇴원한 학생은 시험을 배정할 수 없습니다.';
  end if;
  return new;
end; $$;
create trigger guard_student_assignment before insert on public.exam_assignments
for each row execute function public.guard_student_assignment();

create function public.guard_enrollment_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('anon','authenticated') and
    (new.enabled is distinct from old.enabled or new.withdrawn_at is distinct from old.withdrawn_at)
  then raise exception '학생 등록 상태를 변경할 권한이 없습니다.'; end if;
  return new;
end; $$;
create trigger guard_enrollment_fields before update on public.profiles
for each row execute function public.guard_enrollment_fields();
