-- ============================================================
-- Full staff/management integration
-- Run once in Supabase -> SQL Editor.
-- Safe to run more than once.
-- ============================================================

alter table public.suggestions
  add column if not exists submitter_name text,
  add column if not exists submitter_email text,
  add column if not exists needs_staff_reply boolean not null default false,
  add column if not exists needs_management_reply boolean not null default false,
  add column if not exists pending_staff_messages integer not null default 0,
  add column if not exists pending_management_messages integer not null default 0,
  add column if not exists closed_at timestamptz,
  add column if not exists resolution_summary text;

create table if not exists public.categories (
  id uuid default gen_random_uuid() primary key,
  key text not null unique,
  label text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;

drop policy if exists "Anyone can view categories" on public.categories;
create policy "Anyone can view categories" on public.categories
  for select using (true);

drop policy if exists "Admins can manage categories" on public.categories;
create policy "Admins can manage categories" on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;

alter table public.responses
  add column if not exists author_role text,
  add column if not exists needs_staff_reply boolean not null default false,
  add column if not exists requires_reason boolean not null default false;

create table if not exists public.notifications (
  id uuid default gen_random_uuid() primary key,
  recipient_role text not null check (recipient_role in ('staff', 'management')),
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  notification_type text not null,
  message text not null,
  reference_number text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_role_created_at_idx
  on public.notifications (recipient_role, created_at desc);

create index if not exists notifications_suggestion_id_idx
  on public.notifications (suggestion_id);

update public.responses
set author_role = case
  when admin_id is null then 'staff'
  when decision is not null then 'management'
  else 'management'
end
where author_role is null;

update public.suggestions s
set
  closed_at = coalesce(s.closed_at, s.updated_at, now()),
  resolution_summary = coalesce(
    s.resolution_summary,
    (
      select r.response_text
      from public.responses r
      where r.suggestion_id = s.id and r.decision is not null
      order by r.created_at desc
      limit 1
    )
  ),
  needs_staff_reply = false,
  needs_management_reply = false
where s.status in ('accepted', 'rejected')
  and s.closed_at is null;

update public.suggestions s
set
  needs_staff_reply = false,
  needs_management_reply = true
where s.closed_at is null
  and (
    select coalesce(r.author_role, case when r.admin_id is null then 'staff' else 'management' end)
    from public.responses r
    where r.suggestion_id = s.id
    order by r.created_at desc
    limit 1
  ) = 'staff';

alter table public.notifications enable row level security;

drop policy if exists "Admins can manage notifications" on public.notifications;
create policy "Admins can manage notifications" on public.notifications
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.notifications to authenticated;

create or replace function public.notify(
  p_recipient_role text,
  p_suggestion_id uuid,
  p_notification_type text,
  p_message text,
  p_reference_number text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (
    recipient_role, suggestion_id, notification_type, message, reference_number
  )
  values (
    p_recipient_role, p_suggestion_id, p_notification_type, p_message, p_reference_number
  );
end;
$$;

alter function public.notify(text, uuid, text, text, text) owner to postgres;
revoke all on function public.notify(text, uuid, text, text, text) from public;
grant execute on function public.notify(text, uuid, text, text, text) to authenticated;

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

create or replace function public.management_set_status(
  p_suggestion_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion public.suggestions%rowtype;
  v_decision text := case when p_status in ('accepted', 'rejected') then p_status else null end;
  v_pending integer;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_status in ('accepted', 'rejected') then
    raise exception 'A response and explanation are required to accept or reject';
  end if;
  if p_status not in ('submitted', 'under_review', 'in_progress') then
    raise exception 'Invalid status';
  end if;

  select * into v_suggestion from public.suggestions where id = p_suggestion_id;
  if v_suggestion.id is null then
    raise exception 'Suggestion not found';
  end if;
  if v_suggestion.closed_at is not null then
    raise exception 'This conversation is closed';
  end if;

  update public.suggestions
  set
    status = p_status,
    needs_staff_reply = false,
    needs_management_reply = false,
    updated_at = now()
  where id = v_suggestion.id;

  insert into public.responses (
    suggestion_id,
    admin_id,
    author_role,
    response_text,
    decision
  )
  values (
    v_suggestion.id,
    auth.uid(),
    'management',
    'Status changed to ' || p_status || '.',
    v_decision
  );

  perform public.notify(
    'staff',
    v_suggestion.id,
    'status_changed',
    'Status changed to ' || p_status || ' for "' || v_suggestion.title || '".',
    v_suggestion.reference_number
  );
end;
$$;

alter function public.management_set_status(uuid, text) owner to postgres;
revoke all on function public.management_set_status(uuid, text) from public;
grant execute on function public.management_set_status(uuid, text) to authenticated;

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
  select n.id, n.notification_type::text, n.message::text, n.reference_number::text, n.read, n.created_at
  from public.notifications n
  where n.recipient_role = 'staff' and n.suggestion_id = v_suggestion_id
  order by n.created_at desc
  limit 20;
end;
$$;

alter function public.get_staff_notifications(text) owner to postgres;
revoke all on function public.get_staff_notifications(text) from public;
grant execute on function public.get_staff_notifications(text) to anon, authenticated;

create or replace function public.mark_staff_notifications_read(
  p_reference_number text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suggestion_id uuid;
begin
  select id into v_suggestion_id
  from public.suggestions
  where upper(reference_number) = upper(btrim(coalesce(p_reference_number, '')));

  if v_suggestion_id is null then
    return;
  end if;

  update public.notifications
  set read = true
  where recipient_role = 'staff'
    and suggestion_id = v_suggestion_id
    and read = false;
end;
$$;

alter function public.mark_staff_notifications_read(text) owner to postgres;
revoke all on function public.mark_staff_notifications_read(text) from public;
grant execute on function public.mark_staff_notifications_read(text) to anon, authenticated;

create or replace function public.mark_management_notifications_read()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  update public.notifications
  set read = true
  where recipient_role = 'management' and read = false;
end;
$$;

alter function public.mark_management_notifications_read() owner to postgres;
revoke all on function public.mark_management_notifications_read() from public;
grant execute on function public.mark_management_notifications_read() to authenticated;

drop policy if exists "Anyone can view suggestions by reference" on public.suggestions;
drop policy if exists "Anyone can view responses for suggestions" on public.responses;

revoke select on public.responses from anon;

do $$
begin
  alter table public.suggestions add constraint suggestions_status_check
    check (status in ('submitted', 'under_review', 'accepted', 'in_progress', 'rejected'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.suggestions add constraint suggestions_anonymous_identity_check
    check (not anonymous or (submitter_name is null and submitter_email is null and submitter_id is null)) not valid;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.responses add constraint responses_author_role_check
    check (author_role in ('staff', 'management'));
exception when duplicate_object then null;
end $$;

create or replace function public.set_response_author_role()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.author_role is null then
    new.author_role := case when new.admin_id is null then 'staff' else 'management' end;
  end if;
  return new;
end;
$$;

drop trigger if exists set_response_author_role on public.responses;
create trigger set_response_author_role
  before insert on public.responses
  for each row execute function public.set_response_author_role();

create or replace function public.set_suggestion_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_suggestion_updated_at on public.suggestions;
create trigger set_suggestion_updated_at
  before update on public.suggestions
  for each row execute function public.set_suggestion_updated_at();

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

revoke select on public.suggestions from anon, authenticated;
revoke select (
  id,
  reference_number,
  title,
  description,
  category,
  anonymous,
  status,
  priority,
  created_at,
  updated_at
) on public.suggestions from anon;
revoke select on public.responses from anon;
grant select on public.responses to authenticated;

alter table public.suggestions replica identity full;
alter table public.responses replica identity full;
alter table public.notifications replica identity full;

update public.notifications n
set message = replace(n.message, s.reference_number, s.title)
from public.suggestions s
where n.suggestion_id = s.id
  and n.message like '%' || s.reference_number || '%';

notify pgrst, 'reload schema';
