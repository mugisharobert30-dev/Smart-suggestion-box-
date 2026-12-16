-- Assistant accounts + recipient-owned assignment
-- Run after route_suggestions.sql

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_assign_assistant boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recipient_id uuid REFERENCES public.profiles (user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS profiles_recipient_id_idx ON public.profiles (recipient_id);

-- Allow assistant role in existing role checks (drop/recreate common constraint name safely)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', r.conname);
  END LOOP;
  UPDATE public.profiles SET role='recipient' WHERE lower(coalesce(role,''))='manager';
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (lower(coalesce(role,'')) IN ('employee','recipient','admin','superadmin','assistant'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.is_management()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid()
      AND lower(coalesce(role,'')) IN ('recipient','admin','superadmin')
  );
$$;

-- Access: admins/superadmins all; recipients see directed or their-assistant-assigned; assistant sees assigned.
CREATE OR REPLACE FUNCTION public.can_access_suggestion(p_suggestion_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.suggestions s
    WHERE s.id = p_suggestion_id
      AND (
        (
          EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND lower(coalesce(p.role,''))='recipient')
          AND (
            auth.uid() = ANY (COALESCE(s.directed_to, ARRAY[]::uuid[]))
            OR EXISTS (
              SELECT 1 FROM public.profiles a
              WHERE a.user_id = s.assigned_to AND a.recipient_id = auth.uid()
            )
          )
        )
        OR s.assigned_to = auth.uid()
      )
  );
$$;

ALTER FUNCTION public.can_access_suggestion(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_access_suggestion(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.can_access_suggestion(uuid) TO authenticated;

DROP VIEW IF EXISTS public.management_suggestions CASCADE;
CREATE VIEW public.management_suggestions AS
SELECT
  s.id, s.reference_number, s.title, s.description, s.category, s.anonymous,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_id END AS submitter_id,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_name END AS submitter_name,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_email END AS submitter_email,
  s.status, s.priority, s.attachment_path,
  s.assigned_to, s.assigned_at, s.assigned_by,
  s.directed_to, s.directed_at,
  s.needs_staff_reply, s.needs_management_reply,
  s.closed_at, s.resolution_summary,
  s.created_at, s.updated_at,
  s.pending_staff_messages, s.pending_management_messages
FROM public.suggestions s
WHERE public.can_access_suggestion(s.id);

GRANT SELECT ON public.management_suggestions TO authenticated;

DROP FUNCTION IF EXISTS public.create_assistant_account(text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.create_assistant_account(
  p_email text,
  p_password text,
  p_display_name text DEFAULT NULL,
  p_recipient_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  v_identity jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin or superadmin can create assistants';
  END IF;

  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Email address "%" is invalid', p_email;
  END IF;
  IF length(p_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'An account with this email already exists';
  END IF;
  IF p_recipient_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_recipient_id AND lower(coalesce(role,'')) = 'recipient'
  ) THEN
    RAISE EXCEPTION 'Select a valid recipient for this assistant';
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', coalesce(p_display_name, '')),
    now(), now(), '', '', '', ''
  );

  v_identity := jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true);
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='auth' AND table_name='identities' AND column_name='provider_id') THEN
    INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_user_id::text, v_user_id, v_identity, 'email', now(), now(), now());
  ELSE
    INSERT INTO auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_user_id, v_identity, 'email', now(), now(), now());
  END IF;

  INSERT INTO public.profiles (user_id, display_name, role, recipient_id, can_assign_assistant)
  VALUES (v_user_id, NULLIF(trim(p_display_name), ''), 'assistant', p_recipient_id, false);

  RETURN v_user_id;
END;
$$;

ALTER FUNCTION public.create_assistant_account(text, text, text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_assistant_account(text, text, text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.create_assistant_account(text, text, text, uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.set_recipient_assignment_permission(uuid, boolean);
DROP FUNCTION IF EXISTS public.set_manager_assignment_permission(uuid, boolean);
CREATE OR REPLACE FUNCTION public.set_recipient_assignment_permission(p_user_id uuid, p_can_assign boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_role text;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only a superadmin can change permissions';
  END IF;
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id = p_user_id;
  IF v_role IS NULL OR v_role NOT IN ('recipient','admin') THEN
    RAISE EXCEPTION 'Recipient/admin not found';
  END IF;
  UPDATE public.profiles SET can_assign_assistant = coalesce(p_can_assign,false) WHERE user_id = p_user_id;
END;
$$;

ALTER FUNCTION public.set_recipient_assignment_permission(uuid, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_recipient_assignment_permission(uuid, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.set_recipient_assignment_permission(uuid, boolean) TO authenticated;

DROP FUNCTION IF EXISTS public.update_assistant_account(uuid, text, text, uuid);
CREATE OR REPLACE FUNCTION public.update_assistant_account(
  p_user_id uuid,
  p_display_name text DEFAULT NULL,
  p_password text DEFAULT NULL,
  p_recipient_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE v_role text;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Only an admin or superadmin can manage assistants'; END IF;
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id = p_user_id;
  IF v_role <> 'assistant' THEN RAISE EXCEPTION 'Assistant account not found'; END IF;
  IF p_recipient_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_recipient_id AND lower(coalesce(role,'')) IN ('recipient','admin','superadmin')
  ) THEN RAISE EXCEPTION 'Select a valid recipient for this assistant'; END IF;
  IF p_password IS NOT NULL AND length(p_password) > 0 AND length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;

  UPDATE public.profiles
  SET display_name = COALESCE(NULLIF(trim(p_display_name), ''), display_name),
      recipient_id = COALESCE(p_recipient_id, recipient_id)
  WHERE user_id = p_user_id;

  IF p_password IS NOT NULL AND length(p_password) > 0 THEN
    UPDATE auth.users SET encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() WHERE id = p_user_id;
  END IF;
END;
$$;

ALTER FUNCTION public.update_assistant_account(uuid, text, text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.update_assistant_account(uuid, text, text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.update_assistant_account(uuid, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_admin_account(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_role text; v_superadmin_count int;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Only an admin can manage team accounts'; END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot delete your own account'; END IF;
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id = p_user_id;
  IF v_role IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
  IF v_role = 'superadmin' THEN
    SELECT count(*) INTO v_superadmin_count FROM public.profiles WHERE lower(role)='superadmin';
    IF v_superadmin_count <= 1 THEN RAISE EXCEPTION 'Cannot delete the last superadmin'; END IF;
  END IF;
  UPDATE public.responses SET admin_id = auth.uid() WHERE admin_id = p_user_id;
  UPDATE public.suggestions SET submitter_id = NULL WHERE submitter_id = p_user_id;
  UPDATE public.suggestions SET assigned_to = NULL, assigned_at = NULL WHERE assigned_to = p_user_id;
  UPDATE public.suggestions SET assigned_by = NULL WHERE assigned_by = p_user_id;
  UPDATE public.profiles SET recipient_id = NULL WHERE recipient_id = p_user_id;
  DELETE FROM public.profiles WHERE user_id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

ALTER FUNCTION public.delete_admin_account(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.delete_admin_account(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.delete_admin_account(uuid) TO authenticated;

-- Assignment RPC (recipient only; own assistants if permitted)
CREATE OR REPLACE FUNCTION public.management_update_suggestion(
  p_suggestion_id uuid,
  p_status text DEFAULT NULL,
  p_priority boolean DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_suggestion public.suggestions%rowtype;
  v_role text;
  v_can_assign boolean;
  v_assistant_recipient uuid;
BEGIN
  IF NOT public.is_management() THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT * INTO v_suggestion FROM public.suggestions WHERE id = p_suggestion_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Suggestion not found'; END IF;
  IF NOT public.can_access_suggestion(p_suggestion_id) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT lower(coalesce(role,'')), coalesce(can_assign_assistant,false)
    INTO v_role, v_can_assign
  FROM public.profiles WHERE user_id = auth.uid();

  IF p_assigned_to IS NOT NULL THEN
    SELECT recipient_id INTO v_assistant_recipient FROM public.profiles WHERE user_id = p_assigned_to AND lower(coalesce(role,''))='assistant';
    IF NOT FOUND THEN RAISE EXCEPTION 'You can only assign an assistant'; END IF;

    IF v_role = 'recipient' THEN
      IF NOT v_can_assign THEN RAISE EXCEPTION 'An admin has not granted you permission to assign assistants'; END IF;
      IF v_assistant_recipient IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'You can only assign your own assistants'; END IF;
    END IF;
  END IF;

  UPDATE public.suggestions
  SET status = COALESCE(p_status, status),
      priority = COALESCE(p_priority, priority),
      assigned_to = CASE WHEN p_assigned_to IS NULL THEN assigned_to ELSE p_assigned_to END,
      assigned_at = CASE WHEN p_assigned_to IS NULL THEN assigned_at ELSE now() END,
      assigned_by = CASE WHEN p_assigned_to IS NULL THEN assigned_by ELSE auth.uid() END,
      updated_at = now()
  WHERE id = p_suggestion_id;

  -- allow clearing assignment by passing a sentinel? keep simple: use direct update via RPC only when setting.
END;
$$;

ALTER FUNCTION public.management_update_suggestion(uuid, text, boolean, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.management_update_suggestion(uuid, text, boolean, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.management_update_suggestion(uuid, text, boolean, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_assignment_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_role text; v_can boolean; v_assistant_recipient uuid;
BEGIN
  IF current_user = 'authenticated' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    IF NOT public.is_management() THEN RAISE EXCEPTION 'Only a management team member can assign tasks'; END IF;
    IF NOT public.can_access_suggestion(NEW.id) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    IF NEW.assigned_to IS NOT NULL THEN
      SELECT recipient_id INTO v_assistant_recipient FROM public.profiles WHERE user_id = NEW.assigned_to AND lower(coalesce(role,''))='assistant';
      IF NOT FOUND THEN RAISE EXCEPTION 'You can only assign an assistant'; END IF;
      SELECT lower(coalesce(role,'')), coalesce(can_assign_assistant,false) INTO v_role, v_can FROM public.profiles WHERE user_id = auth.uid();
      IF v_role = 'recipient' THEN
        IF NOT v_can THEN RAISE EXCEPTION 'An admin has not granted you permission to assign assistants'; END IF;
        IF v_assistant_recipient IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'You can only assign your own assistants'; END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_assignment_permissions() OWNER TO postgres;
DROP TRIGGER IF EXISTS enforce_assignment_permissions ON public.suggestions;
CREATE TRIGGER enforce_assignment_permissions
  BEFORE UPDATE ON public.suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_assignment_permissions();

NOTIFY pgrst, 'reload schema';
