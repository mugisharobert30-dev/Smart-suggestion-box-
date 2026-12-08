drop function if exists public.management_update_suggestion(uuid, boolean, uuid, boolean);

create function public.management_update_suggestion(
  p_suggestion_id uuid,
  p_priority boolean default null,
  p_assigned_to uuid default null,
  p_clear_assignment boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_has_assignment boolean := coalesce(p_clear_assignment, false) or p_assigned_to is not null;
begin
  select lower(coalesce(role, '')) into v_role
  from public.profiles
  where user_id = auth.uid();

  if v_role is null or v_role not in ('admin', 'superadmin') then
    raise exception 'Not authorized';
  end if;

  if v_has_assignment and v_role <> 'superadmin' then
    raise exception 'Only a superadmin can assign tasks';
  end if;

  if p_assigned_to is not null and not exists (
    select 1 from public.profiles
    where user_id = p_assigned_to and lower(role) in ('admin', 'superadmin')
  ) then
    raise exception 'Assignee must be an admin';
  end if;

  update public.suggestions
  set
    priority = coalesce(p_priority, priority),
    assigned_to = case
      when not v_has_assignment then assigned_to
      when coalesce(p_clear_assignment, false) then null
      else p_assigned_to
    end,
    assigned_at = case
      when not v_has_assignment then assigned_at
      when coalesce(p_clear_assignment, false) then null
      else now()
    end,
    assigned_by = case
      when not v_has_assignment then assigned_by
      when coalesce(p_clear_assignment, false) then null
      else auth.uid()
    end,
    updated_at = now()
  where id = p_suggestion_id;

  if not found then
    raise exception 'Suggestion not found';
  end if;
end;
$$;

alter function public.management_update_suggestion(uuid, boolean, uuid, boolean) owner to postgres;
revoke all on function public.management_update_suggestion(uuid, boolean, uuid, boolean) from public;
grant execute on function public.management_update_suggestion(uuid, boolean, uuid, boolean) to authenticated;

create or replace function public.reply_to_suggestion(
  p_reference_number text,
  p_response_text text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion public.suggestions%rowtype;
  v_response_id uuid;
  v_text text := btrim(coalesce(p_response_text, ''));
  v_pending integer;
begin
  if v_text = '' then
    raise exception 'Reply cannot be empty';
  end if;
  if length(v_text) > 2000 then
    raise exception 'Reply is too long';
  end if;

  select * into v_suggestion
  from public.suggestions
  where upper(reference_number) = upper(btrim(coalesce(p_reference_number, '')));

  if v_suggestion.id is null then
    raise exception 'Suggestion not found';
  end if;
  if v_suggestion.closed_at is not null then
    raise exception 'This conversation is closed';
  end if;

  v_pending := coalesce(v_suggestion.pending_management_messages, 0) + 1;

  insert into public.responses (
    suggestion_id, admin_id, author_role, response_text, decision
  )
  values (v_suggestion.id, null, 'staff', v_text, null)
  returning id into v_response_id;

  update public.suggestions
  set
    status = case
      when status in ('accepted', 'rejected') then status
      else 'under_review'
    end,
    needs_staff_reply = false,
    needs_management_reply = true,
    pending_management_messages = v_pending,
    updated_at = now()
  where id = v_suggestion.id;

  perform public.notify(
    'management',
    v_suggestion.id,
    'staff_reply',
    'Staff sent ' || v_pending || ' new repl' ||
      case when v_pending = 1 then 'y' else 'ies' end ||
      ' on "' || v_suggestion.title || '".',
    v_suggestion.reference_number
  );

  return v_response_id;
end;
$$;

alter function public.reply_to_suggestion(text, text) owner to postgres;
revoke all on function public.reply_to_suggestion(text, text) from public;
grant execute on function public.reply_to_suggestion(text, text) to anon, authenticated;

create or replace function public.management_respond(
  p_suggestion_id uuid,
  p_response_text text,
  p_status text,
  p_needs_clarification boolean default false,
  p_resolution_summary text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion public.suggestions%rowtype;
  v_response_id uuid;
  v_text text := btrim(coalesce(p_response_text, ''));
  v_decision text := case when p_status in ('accepted', 'rejected') then p_status else null end;
  v_is_closure boolean := p_status in ('accepted', 'rejected');
  v_notification_type text;
  v_message text;
  v_pending integer;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_status not in ('submitted', 'under_review', 'accepted', 'in_progress', 'rejected') then
    raise exception 'Invalid status';
  end if;
  if v_text = '' then
    raise exception 'Response cannot be empty';
  end if;
  if length(v_text) > 2000 then
    raise exception 'Response is too long';
  end if;
  if coalesce(p_needs_clarification, false) and v_is_closure then
    raise exception 'A clarification request cannot close a suggestion';
  end if;

  select * into v_suggestion from public.suggestions where id = p_suggestion_id;
  if v_suggestion.id is null then
    raise exception 'Suggestion not found';
  end if;
  if v_suggestion.closed_at is not null then
    raise exception 'This conversation is closed';
  end if;

  v_pending := coalesce(v_suggestion.pending_staff_messages, 0) + 1;

  insert into public.responses (
    suggestion_id,
    admin_id,
    author_role,
    response_text,
    decision,
    needs_staff_reply,
    requires_reason
  )
  values (
    v_suggestion.id,
    auth.uid(),
    'management',
    v_text,
    v_decision,
    coalesce(p_needs_clarification, false),
    v_decision is not null
  )
  returning id into v_response_id;

  update public.suggestions
  set
    status = p_status,
    needs_staff_reply = coalesce(p_needs_clarification, false),
    needs_management_reply = false,
    pending_staff_messages = v_pending,
    closed_at = case when v_is_closure then now() else null end,
    resolution_summary = case when v_is_closure then coalesce(p_resolution_summary, v_text) else null end,
    updated_at = now()
  where id = v_suggestion.id;

  if coalesce(p_needs_clarification, false) then
    v_notification_type := 'clarification_requested';
    v_message := 'Management requested clarification on "' || v_suggestion.title || '".';
  elsif v_is_closure then
    v_notification_type := 'final_decision';
    v_message := 'Management closed "' || v_suggestion.title || '" as ' || p_status || '.';
  else
    v_notification_type := 'management_reply';
    v_message := 'Management sent ' || v_pending || ' new repl' ||
      case when v_pending = 1 then 'y' else 'ies' end ||
      ' on "' || v_suggestion.title || '".';
  end if;

  perform public.notify(
    'staff', v_suggestion.id, v_notification_type, v_message, v_suggestion.reference_number
  );

  return v_response_id;
end;
$$;

alter function public.management_respond(uuid, text, text, boolean, text) owner to postgres;
revoke all on function public.management_respond(uuid, text, text, boolean, text) from public;
grant execute on function public.management_respond(uuid, text, text, boolean, text) to authenticated;

update public.notifications n
set message = replace(n.message, s.reference_number, s.title)
from public.suggestions s
where n.suggestion_id = s.id
  and n.message like '%' || s.reference_number || '%';

notify pgrst, 'reload schema';
