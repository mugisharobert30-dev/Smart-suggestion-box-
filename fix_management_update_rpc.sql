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

notify pgrst, 'reload schema';
