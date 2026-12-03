-- Page only exams assigned to the selected grade, so unrelated grades never create empty pages.
create or replace function public.teacher_record_exam_page(p_grade text,p_start timestamptz default null,p_end timestamptz default null,p_page integer default 0)
returns jsonb language sql stable security invoker set search_path=public as $$
with eligible as (
  select e.id,e.title,e.created_at,e.ends_at,e.starts_at,e.passing_score,e.status,e.source_type
  from public.teacher_exams e
  where e.source_type<>'수행평가' and (p_start is null or e.created_at>=p_start) and (p_end is null or e.created_at<p_end)
  and exists(select 1 from public.exam_assignments a join public.profiles p on p.id=a.user_id
    where a.exam_id=e.id and coalesce(a.assigned_grade,p.base_grade)=p_grade)
), paged as (
  select * from eligible order by created_at desc,id limit 20 offset greatest(p_page,0)*20
)
select jsonb_build_object('exams',coalesce((select jsonb_agg(to_jsonb(paged) order by created_at desc,id) from paged),'[]'::jsonb),'count',(select count(*) from eligible));
$$;
revoke all on function public.teacher_record_exam_page(text,timestamptz,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.teacher_record_exam_page(text,timestamptz,timestamptz,integer) to service_role;
