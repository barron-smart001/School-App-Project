create or replace function public.verify_student_record(
  p_school_name text,
  p_matric_number text,
  p_date_of_birth date
)
returns table (
  full_name text,
  matric_number text,
  department text,
  faculty text,
  level text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    registry.full_name,
    registry.matric_number,
    registry.department,
    registry.faculty,
    registry.level
  from public.student_registry as registry
  where btrim(lower(registry.school_name)) = btrim(lower(p_school_name))
    and upper(registry.matric_number) = upper(btrim(p_matric_number))
    and registry.date_of_birth = p_date_of_birth
  limit 1;
$$;

revoke all on function public.verify_student_record(text, text, date) from public;
grant execute on function public.verify_student_record(text, text, date)
  to anon, authenticated;
