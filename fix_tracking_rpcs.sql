alter table public.suggestions
  add column if not exists pending_staff_messages integer not null default 0,
  add column if not exists pending_management_messages integer not null default 0;

drop function if exists public.get_staff_suggestion(text);

create function public.get_staff_suggestion(p_reference_number text)
returns table (
  id uuid,
  reference_number text,
  title text,
  description text,
  category text,
  anonymous boolean,
  status text,
  priority boolean,
  needs_staff_reply boolean,
  pending_staff_messages integer,
  closed_at timestamptz,
  resolution_summary text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select
    s.id,
    s.reference_number::text,
    s.title::text,
    s.description::text,
    s.category::text,
    s.anonymous,
    s.status::text,
    s.priority,
    coalesce(s.needs_staff_reply, false),
    coalesce(s.pending_staff_messages, 0),
    s.closed_at,
    s.resolution_summary::text,
    s.created_at,
    s.updated_at
  from public.suggestions s
  where upper(s.reference_number) = upper(btrim(coalesce(p_reference_number, '')));
end;
$$;

alter function public.get_staff_suggestion(text) owner to postgres;
revoke all on function public.get_staff_suggestion(text) from public;
grant execute on function public.get_staff_suggestion(text) to anon, authenticated;

create or replace function public.get_staff_conversation(p_reference_number text)
returns table (
  id uuid,
  suggestion_id uuid,
  author_role text,
  response_text text,
  decision text,
  needs_staff_reply boolean,
  requires_reason boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion_id uuid;
begin
  select s.id into v_suggestion_id
  from public.suggestions s
  where upper(s.reference_number) = upper(btrim(coalesce(p_reference_number, '')));

  if v_suggestion_id is null then
    raise exception 'Suggestion not found';
  end if;

  return query
  select
    r.id,
    r.suggestion_id,
    coalesce(r.author_role, case when r.admin_id is null then 'staff' else 'management' end)::text,
    r.response_text::text,
    r.decision::text,
    r.needs_staff_reply,
    r.requires_reason,
    r.created_at
  from public.responses r
  where r.suggestion_id = v_suggestion_id
  order by r.created_at asc;
end;
$$;

alter function public.get_staff_conversation(text) owner to postgres;
revoke all on function public.get_staff_conversation(text) from public;
grant execute on function public.get_staff_conversation(text) to anon, authenticated;

create or replace function public.get_staff_notifications(
  p_reference_number text
)
returns table (
  id uuid,
  notification_type text,
  message text,
  reference_number text,
  read boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion_id uuid;
begin
  select s.id into v_suggestion_id
  from public.suggestions s
  where upper(s.reference_number) = upper(btrim(coalesce(p_reference_number, '')));

  if v_suggestion_id is null then
    return;
  end if;

  return query
  select
    n.id,
    n.notification_type::text,
    n.message::text,
    n.reference_number::text,
    n.read,
    n.created_at
  from public.notifications n
  where n.recipient_role = 'staff' and n.suggestion_id = v_suggestion_id
  order by n.created_at desc
  limit 20;
end;
$$;

alter function public.get_staff_notifications(text) owner to postgres;
revoke all on function public.get_staff_notifications(text) from public;
grant execute on function public.get_staff_notifications(text) to anon, authenticated;

drop view if exists public.management_suggestions cascade;

create view public.management_suggestions as
select
  id,
  reference_number,
  title,
  description,
  category,
  anonymous,
  case when anonymous then null else submitter_id end as submitter_id,
  case when anonymous then null else submitter_name end as submitter_name,
  case when anonymous then null else submitter_email end as submitter_email,
  status,
  priority,
  attachment_path,
  assigned_to,
  assigned_at,
  assigned_by,
  needs_staff_reply,
  needs_management_reply,
  closed_at,
  resolution_summary,
  created_at,
  updated_at,
  pending_staff_messages,
  pending_management_messages
from public.suggestions
where public.is_admin();

grant select on public.management_suggestions to authenticated;

notify pgrst, 'reload schema';
