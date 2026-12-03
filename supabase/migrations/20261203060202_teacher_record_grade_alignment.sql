-- Match the existing studentView automatic grade advancement (Korea calendar year).
create or replace function public.profile_school_grade(p_grade text,p_year integer)
returns text language sql stable security invoker set search_path=public as $$
select case when array_position(array['중1','중2','중3','고1','고2','고3','졸업'],regexp_replace(p_grade,'\s','','g')) is null or p_year is null or p_year=0 then p_grade
else (array['중1','중2','중3','고1','고2','고3','졸업'])[least(7,array_position(array['중1','중2','중3','고1','고2','고3','졸업'],regexp_replace(p_grade,'\s','','g'))+greatest(extract(year from now() at time zone 'Asia/Seoul')::integer-p_year,0))] end;
$$;
revoke all on function public.profile_school_grade(text,integer) from public,anon,authenticated;
grant execute on function public.profile_school_grade(text,integer) to service_role;
create or replace function public.snapshot_exam_assignment()
returns trigger language plpgsql set search_path=public as $$
begin
  select public.profile_school_grade(base_grade,base_year) into new.assigned_grade from public.profiles where id=new.user_id;
  select passing_score into new.passing_score_snapshot from public.teacher_exams where id=new.exam_id;
  return new;
end; $$;
create or replace function public.snapshot_teacher_result()
returns trigger language plpgsql set search_path=public as $$
declare cutoff integer; school_grade text;
begin
  if new.teacher_exam_id is not null then
    select passing_score into cutoff from public.teacher_exams where id=new.teacher_exam_id;
    select public.profile_school_grade(base_grade,base_year) into school_grade from public.profiles where id=new.user_id;
    new.raw_result := coalesce(new.raw_result,'{}'::jsonb) || jsonb_build_object(
      'passingScore',cutoff,'studentGrade',school_grade,'passed',new.score>=cutoff);
  end if;
  return new;
end; $$;
-- Page only exams assigned to the selected grade, so unrelated grades never create empty pages.
create or replace function public.teacher_record_exam_page(p_grade text,p_start timestamptz default null,p_end timestamptz default null,p_page integer default 0)
returns jsonb language sql stable security invoker set search_path=public as $$
with eligible as (
  select e.id,e.title,e.created_at,e.ends_at,e.starts_at,e.passing_score,e.status,e.source_type
  from public.teacher_exams e
  where e.source_type<>'수행평가' and (p_start is null or e.created_at>=p_start) and (p_end is null or e.created_at<p_end)
  and exists(select 1 from public.exam_assignments a join public.profiles p on p.id=a.user_id
    where a.exam_id=e.id and coalesce(a.assigned_grade,public.profile_school_grade(p.base_grade,p.base_year))=p_grade)
), paged as (
  select * from eligible order by created_at desc,id limit 20 offset greatest(p_page,0)*20
)
select jsonb_build_object('exams',coalesce((select jsonb_agg(to_jsonb(paged) order by created_at desc,id) from paged),'[]'::jsonb),'count',(select count(*) from eligible));
$$;
revoke all on function public.teacher_record_exam_page(text,timestamptz,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.teacher_record_exam_page(text,timestamptz,timestamptz,integer) to service_role;
