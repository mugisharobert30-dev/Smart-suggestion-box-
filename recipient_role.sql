-- Final role/permission model
-- Run LAST (after route_suggestions.sql, open_assignment.sql, assistants.sql).
-- Safe to re-run.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Helpers ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_recipient() 
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND lower(coalesce(role,'')) = 'recipient'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_role()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND lower(coalesce(role,'')) IN ('admin','superadmin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND lower(coalesce(role,'')) = 'superadmin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_management()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND lower(coalesce(role,'')) IN ('recipient','admin','superadmin')
  );
$$;

-- Broad helper kept for backward compatibility with older RPCs that use is_admin()
-- as "management access". Use has_admin_role() for real-admin-only actions.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT public.is_management();
$$;

ALTER FUNCTION public.is_recipient() OWNER TO postgres;
ALTER FUNCTION public.has_admin_role() OWNER TO postgres;
ALTER FUNCTION public.is_superadmin() OWNER TO postgres;
CREATE OR REPLACE FUNCTION public.can_view_profile(p_user_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT p_user_id = auth.uid()
     OR public.has_admin_role()
     OR (
       public.is_recipient()
       AND EXISTS (
         SELECT 1 FROM public.profiles p
         WHERE p.user_id = p_user_id
           AND lower(coalesce(p.role,'')) = 'assistant'
           AND p.recipient_id = auth.uid()
       )
     );
$$;

ALTER FUNCTION public.is_recipient() OWNER TO postgres;
ALTER FUNCTION public.has_admin_role() OWNER TO postgres;
ALTER FUNCTION public.is_superadmin() OWNER TO postgres;
ALTER FUNCTION public.is_management() OWNER TO postgres;
ALTER FUNCTION public.is_admin() OWNER TO postgres;
ALTER FUNCTION public.can_view_profile(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_view_profile(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated;

-- 2. Role constraint / columns --------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_assign_assistant boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS recipient_id uuid REFERENCES public.profiles (user_id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='profiles' AND column_name='manager_id'
  ) THEN
    UPDATE public.profiles SET recipient_id = manager_id WHERE recipient_id IS NULL AND manager_id IS NOT NULL;
  END IF;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND contype='c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (lower(coalesce(role,'')) IN ('employee','recipient','admin','superadmin','assistant'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Migrate old role name.
UPDATE public.profiles SET role='recipient' WHERE lower(coalesce(role,''))='manager';

-- 3. Profiles RLS ---------------------------------------------------------
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Management can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view allowed profiles" ON public.profiles;
CREATE POLICY "Users can view allowed profiles" ON public.profiles
  FOR SELECT USING (public.can_view_profile(user_id));

DROP POLICY IF EXISTS "Admins can update profiles" ON public.profiles;
DROP POLICY IF EXISTS "Superadmins can update profiles" ON public.profiles;
CREATE POLICY "Superadmins can update profiles" ON public.profiles
  FOR UPDATE USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- 4. Suggestions RLS -------------------------------------------------------
DROP POLICY IF EXISTS "Admins can view all suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Management can view all suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Recipients can view routed suggestions" ON public.suggestions;

DROP POLICY IF EXISTS "Admins can update all suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Admins can update suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Management can update suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Recipients can update routed suggestions" ON public.suggestions;

-- 5. Notifications RLS -----------------------------------------------------
DROP POLICY IF EXISTS "Admins can manage notifications" ON public.notifications;
DROP POLICY IF EXISTS "Management can manage notifications" ON public.notifications;
CREATE POLICY "Management can manage notifications" ON public.notifications
  FOR ALL
  USING (
    public.is_management()
    AND (public.has_admin_role() OR recipient_user_id IS NULL OR recipient_user_id = auth.uid())
  )
  WITH CHECK (
    public.is_management()
    AND (public.has_admin_role() OR recipient_user_id IS NULL OR recipient_user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.mark_management_notifications_read()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_management() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE public.notifications
  SET read = true
  WHERE recipient_role = 'management' AND read = false
    AND (public.has_admin_role() OR recipient_user_id IS NULL OR recipient_user_id = auth.uid());
END;
$$;
ALTER FUNCTION public.mark_management_notifications_read() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.mark_management_notifications_read() FROM public;
GRANT EXECUTE ON FUNCTION public.mark_management_notifications_read() TO authenticated;

-- 6. Access helper + management view --------------------------------------
-- Admins/superadmins do NOT have suggestion access (team management only).
CREATE OR REPLACE FUNCTION public.can_access_suggestion(p_suggestion_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.suggestions s
    WHERE s.id = p_suggestion_id
      AND (
        (
          public.is_recipient()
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

CREATE POLICY "Recipients can view routed suggestions" ON public.suggestions
  FOR SELECT USING (public.can_access_suggestion(id));

CREATE POLICY "Recipients can update routed suggestions" ON public.suggestions
  FOR UPDATE USING (public.can_access_suggestion(id)) WITH CHECK (public.can_access_suggestion(id));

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

-- 6b. Responses RLS --------------------------------------------------------
DROP POLICY IF EXISTS "Admins can view responses" ON public.responses;
DROP POLICY IF EXISTS "Admins can view all responses" ON public.responses;
DROP POLICY IF EXISTS "Management can view responses" ON public.responses;
CREATE POLICY "Management can view responses" ON public.responses
  FOR SELECT USING (public.can_access_suggestion(suggestion_id));

DROP POLICY IF EXISTS "Admins can insert responses" ON public.responses;
DROP POLICY IF EXISTS "Management can insert responses" ON public.responses;
CREATE POLICY "Management can insert responses" ON public.responses
  FOR INSERT WITH CHECK (public.is_management() AND public.can_access_suggestion(suggestion_id));

-- 7. Public team list for submit form -------------------------------------
CREATE OR REPLACE FUNCTION public.list_management_team()
RETURNS TABLE (user_id uuid, display_name text, role text)
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT p.user_id, p.display_name, lower(coalesce(p.role,'recipient')) as role
  FROM public.profiles p
  WHERE lower(coalesce(p.role,'')) = 'recipient'
  ORDER BY coalesce(p.display_name, p.user_id::text);
$$;
ALTER FUNCTION public.list_management_team() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.list_management_team() FROM public;
GRANT EXECUTE ON FUNCTION public.list_management_team() TO authenticated;

-- 8. Routing validation ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_suggestion_routing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text;
BEGIN
  IF NEW.directed_to IS NOT NULL THEN
    SELECT array_agg(DISTINCT u ORDER BY u) INTO NEW.directed_to
    FROM unnest(NEW.directed_to) AS u WHERE u IS NOT NULL;
  END IF;
  IF COALESCE(cardinality(NEW.directed_to), 0) = 0 THEN NEW.directed_to := NULL; END IF;

  v_role := lower(coalesce((SELECT role FROM public.profiles WHERE user_id = auth.uid()), ''));

  IF current_user = 'authenticated' AND TG_OP = 'INSERT' AND NOT public.is_admin() THEN
    IF NEW.directed_to IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM unnest(NEW.directed_to) AS u
        LEFT JOIN public.profiles p ON p.user_id = u
        WHERE p.user_id IS NULL OR lower(coalesce(p.role,'')) NOT IN ('recipient','admin','superadmin')
      ) THEN RAISE EXCEPTION 'Invalid management recipient'; END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user = 'authenticated' AND TG_OP = 'UPDATE' AND NEW.directed_to IS DISTINCT FROM OLD.directed_to THEN
    IF NOT public.has_admin_role() THEN RAISE EXCEPTION 'Only an admin or superadmin can change routing'; END IF;
    IF NEW.directed_to IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM unnest(NEW.directed_to) AS u
        LEFT JOIN public.profiles p ON p.user_id = u
        WHERE p.user_id IS NULL OR lower(coalesce(p.role,'')) NOT IN ('recipient','admin','superadmin')
      ) THEN RAISE EXCEPTION 'Invalid management recipient'; END IF;
    END IF;
    NEW.directed_at := now();
  END IF;

  -- Block a recipient from directly updating a suggestion they cannot access.
  IF current_user = 'authenticated' AND TG_OP = 'UPDATE' AND public.is_recipient() AND NOT public.can_access_suggestion(OLD.id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS enforce_suggestion_routing ON public.suggestions;
CREATE TRIGGER enforce_suggestion_routing
  BEFORE INSERT OR UPDATE ON public.suggestions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_suggestion_routing();

-- 9. Account creation ------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_recipient_account(text, text, text);
DROP FUNCTION IF EXISTS public.create_manager_account(text, text, text);
CREATE OR REPLACE FUNCTION public.create_recipient_account(
  p_email text, p_password text, p_display_name text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  v_identity jsonb;
BEGIN
  IF NOT public.has_admin_role() THEN RAISE EXCEPTION 'Only an admin or superadmin can create recipients'; END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN RAISE EXCEPTION 'Email address "%" is invalid', p_email; END IF;
  IF length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email)=v_email) THEN RAISE EXCEPTION 'An account with this email already exists'; END IF;

  INSERT INTO auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
  VALUES ('00000000-0000-0000-0000-000000000000',v_user_id,'authenticated','authenticated',v_email,crypt(p_password,gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}'::jsonb,jsonb_build_object('display_name',coalesce(p_display_name,'')),now(),now(),'','','','');

  v_identity := jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true);
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='auth' AND table_name='identities' AND column_name='provider_id') THEN
    INSERT INTO auth.identities (id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    VALUES (gen_random_uuid(), v_user_id::text, v_user_id, v_identity, 'email', now(), now(), now());
  ELSE
    INSERT INTO auth.identities (id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    VALUES (gen_random_uuid(), v_user_id, v_identity, 'email', now(), now(), now());
  END IF;

  INSERT INTO public.profiles (user_id, display_name, role, can_assign_assistant)
  VALUES (v_user_id, NULLIF(trim(p_display_name),''), 'recipient', false);
  RETURN v_user_id;
END;
$$;
ALTER FUNCTION public.create_recipient_account(text,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_recipient_account(text,text,text) FROM public;
GRANT EXECUTE ON FUNCTION public.create_recipient_account(text,text,text) TO authenticated;

-- assistant create: admin/superadmin
DROP FUNCTION IF EXISTS public.create_assistant_account(text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.create_assistant_account(
  p_email text, p_password text, p_display_name text DEFAULT NULL, p_recipient_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  v_identity jsonb;
BEGIN
  IF public.is_recipient() THEN
    p_recipient_id := auth.uid();
  ELSIF NOT public.has_admin_role() THEN
    RAISE EXCEPTION 'Only a recipient, admin, or superadmin can create assistants';
  END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN RAISE EXCEPTION 'Email address "%" is invalid', p_email; END IF;
  IF length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email)=v_email) THEN RAISE EXCEPTION 'An account with this email already exists'; END IF;
  IF p_recipient_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id=p_recipient_id AND lower(coalesce(role,'')) = 'recipient'
  ) THEN RAISE EXCEPTION 'Select a valid recipient for this assistant'; END IF;

  INSERT INTO auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
  VALUES ('00000000-0000-0000-0000-000000000000',v_user_id,'authenticated','authenticated',v_email,crypt(p_password,gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}'::jsonb,jsonb_build_object('display_name',coalesce(p_display_name,'')),now(),now(),'','','','');

  v_identity := jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true);
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='auth' AND table_name='identities' AND column_name='provider_id') THEN
    INSERT INTO auth.identities (id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    VALUES (gen_random_uuid(), v_user_id::text, v_user_id, v_identity, 'email', now(), now(), now());
  ELSE
    INSERT INTO auth.identities (id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
    VALUES (gen_random_uuid(), v_user_id, v_identity, 'email', now(), now(), now());
  END IF;

  INSERT INTO public.profiles (user_id, display_name, role, recipient_id, can_assign_assistant)
  VALUES (v_user_id, NULLIF(trim(p_display_name),''), 'assistant', p_recipient_id, false);
  RETURN v_user_id;
END;
$$;
ALTER FUNCTION public.create_assistant_account(text,text,text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_assistant_account(text,text,text,uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.create_assistant_account(text,text,text,uuid) TO authenticated;

-- 10. Permission + account updates ----------------------------------------
DROP FUNCTION IF EXISTS public.set_recipient_assignment_permission(uuid, boolean);
DROP FUNCTION IF EXISTS public.set_manager_assignment_permission(uuid, boolean);
CREATE OR REPLACE FUNCTION public.set_recipient_assignment_permission(p_user_id uuid, p_can_assign boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text;
BEGIN
  IF NOT public.has_admin_role() THEN RAISE EXCEPTION 'Only an admin or superadmin can change permissions'; END IF;
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id=p_user_id;
  IF v_role <> 'recipient' THEN RAISE EXCEPTION 'Recipient not found'; END IF;
  UPDATE public.profiles SET can_assign_assistant = coalesce(p_can_assign,false) WHERE user_id=p_user_id;
END;
$$;
ALTER FUNCTION public.set_recipient_assignment_permission(uuid,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_recipient_assignment_permission(uuid,boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.set_recipient_assignment_permission(uuid,boolean) TO authenticated;

DROP FUNCTION IF EXISTS public.update_assistant_account(uuid, text, text, uuid);
CREATE OR REPLACE FUNCTION public.update_assistant_account(
  p_user_id uuid, p_display_name text DEFAULT NULL, p_password text DEFAULT NULL, p_recipient_id uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_role text;
BEGIN
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id=p_user_id;
  IF v_role <> 'assistant' THEN RAISE EXCEPTION 'Assistant account not found'; END IF;
  IF public.is_recipient() THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id=p_user_id AND recipient_id=auth.uid()) THEN
      RAISE EXCEPTION 'You can only manage your own assistants';
    END IF;
    p_recipient_id := auth.uid();
  ELSIF NOT public.has_admin_role() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_recipient_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id=p_recipient_id AND lower(coalesce(role,'')) = 'recipient'
  ) THEN RAISE EXCEPTION 'Select a valid recipient for this assistant'; END IF;
  IF p_password IS NOT NULL AND length(p_password) > 0 AND length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  UPDATE public.profiles SET display_name=COALESCE(NULLIF(trim(p_display_name),''),display_name), recipient_id=COALESCE(p_recipient_id,recipient_id) WHERE user_id=p_user_id;
  IF p_password IS NOT NULL AND length(p_password) > 0 THEN
    UPDATE auth.users SET encrypted_password=crypt(p_password,gen_salt('bf')), updated_at=now() WHERE id=p_user_id;
  END IF;
END;
$$;
ALTER FUNCTION public.update_assistant_account(uuid,text,text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.update_assistant_account(uuid,text,text,uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.update_assistant_account(uuid,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_admin_account(
  p_user_id uuid, p_display_name text DEFAULT NULL, p_role text DEFAULT NULL, p_password text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_caller_role text; v_current_role text; v_new_role text := lower(NULLIF(trim(p_role),'')); v_superadmin_count int;
BEGIN
  SELECT lower(coalesce(role,'')) INTO v_caller_role FROM public.profiles WHERE user_id=auth.uid();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Only an admin or superadmin can manage accounts'; END IF;
  SELECT lower(coalesce(role,'')) INTO v_current_role FROM public.profiles WHERE user_id=p_user_id;
  IF v_current_role IS NULL OR v_current_role NOT IN ('recipient','admin','superadmin') THEN RAISE EXCEPTION 'Team account not found'; END IF;
  IF v_caller_role='admin' AND v_current_role <> 'recipient' THEN RAISE EXCEPTION 'Only a superadmin can manage admin accounts'; END IF;
  IF v_new_role IS NOT NULL THEN
    IF v_new_role NOT IN ('recipient','admin','superadmin') THEN RAISE EXCEPTION 'Role must be "recipient", "admin" or "superadmin"'; END IF;
    IF v_caller_role='admin' AND v_new_role <> 'recipient' THEN RAISE EXCEPTION 'Only a superadmin can create admins'; END IF;
  END IF;
  IF p_user_id=auth.uid() AND v_caller_role='superadmin' AND v_new_role IS NOT NULL AND v_new_role <> 'superadmin' THEN
    RAISE EXCEPTION 'You cannot remove your own superadmin role';
  END IF;
  IF v_current_role='superadmin' AND v_new_role IS NOT NULL AND v_new_role <> 'superadmin' THEN
    SELECT count(*) INTO v_superadmin_count FROM public.profiles WHERE lower(role)='superadmin';
    IF v_superadmin_count <= 1 THEN RAISE EXCEPTION 'Cannot demote the last superadmin'; END IF;
  END IF;
  IF p_password IS NOT NULL AND length(p_password) > 0 AND length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  UPDATE public.profiles SET display_name=COALESCE(NULLIF(trim(p_display_name),''),display_name), role=COALESCE(v_new_role,role) WHERE user_id=p_user_id;
  IF p_password IS NOT NULL AND length(p_password) > 0 THEN
    UPDATE auth.users SET encrypted_password=crypt(p_password,gen_salt('bf')), updated_at=now() WHERE id=p_user_id;
  END IF;
END;
$$;
ALTER FUNCTION public.update_admin_account(uuid,text,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.update_admin_account(uuid,text,text,text) FROM public;
GRANT EXECUTE ON FUNCTION public.update_admin_account(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_admin_account(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_caller_role text; v_role text; v_superadmin_count int;
BEGIN
  SELECT lower(coalesce(role,'')) INTO v_caller_role FROM public.profiles WHERE user_id=auth.uid();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('recipient','admin','superadmin') THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot delete your own account'; END IF;
  SELECT lower(coalesce(role,'')) INTO v_role FROM public.profiles WHERE user_id=p_user_id;
  IF v_role IS NULL OR v_role NOT IN ('recipient','admin','superadmin','assistant') THEN RAISE EXCEPTION 'Team account not found'; END IF;
  IF v_caller_role='recipient' AND NOT (v_role='assistant' AND EXISTS (SELECT 1 FROM public.profiles WHERE user_id=p_user_id AND recipient_id=auth.uid())) THEN RAISE EXCEPTION 'You can only delete your own assistants'; END IF;
  IF v_caller_role='admin' AND v_role IN ('admin','superadmin') THEN RAISE EXCEPTION 'Only a superadmin can delete admin accounts'; END IF;
  IF v_role='superadmin' THEN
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

-- 11. Assignment -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.management_update_suggestion(
  p_suggestion_id uuid,
  p_status text DEFAULT NULL,
  p_priority boolean DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_s public.suggestions%rowtype; v_role text; v_can_assign boolean; v_assistant_recipient uuid;
BEGIN
  IF NOT public.is_management() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO v_s FROM public.suggestions WHERE id = p_suggestion_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Suggestion not found'; END IF;
  IF NOT public.can_access_suggestion(p_suggestion_id) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT lower(coalesce(role,'')), coalesce(can_assign_assistant,false) INTO v_role, v_can_assign
  FROM public.profiles WHERE user_id = auth.uid();

  IF v_role <> 'recipient' THEN RAISE EXCEPTION 'Only a recipient can assign assistants'; END IF;
  IF p_assigned_to IS NOT NULL THEN
    SELECT recipient_id INTO v_assistant_recipient FROM public.profiles WHERE user_id=p_assigned_to AND lower(coalesce(role,''))='assistant';
    IF NOT FOUND THEN RAISE EXCEPTION 'You can only assign an assistant'; END IF;
    IF NOT v_can_assign THEN RAISE EXCEPTION 'An admin has not granted you permission to assign assistants'; END IF;
    IF v_assistant_recipient IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'You can only assign your own assistants'; END IF;
  END IF;

  UPDATE public.suggestions
  SET status = COALESCE(p_status, status),
      priority = COALESCE(p_priority, priority),
      assigned_to = CASE WHEN p_assigned_to IS NULL THEN assigned_to ELSE p_assigned_to END,
      assigned_at = CASE WHEN p_assigned_to IS NULL THEN assigned_at ELSE now() END,
      assigned_by = CASE WHEN p_assigned_to IS NULL THEN assigned_by ELSE auth.uid() END,
      updated_at = now()
  WHERE id = p_suggestion_id;
END;
$$;
ALTER FUNCTION public.management_update_suggestion(uuid,text,boolean,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.management_update_suggestion(uuid,text,boolean,uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.management_update_suggestion(uuid,text,boolean,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_assignment_permissions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; v_can boolean; v_assistant_recipient uuid;
BEGIN
  IF current_user='authenticated' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    IF NOT public.is_recipient() THEN RAISE EXCEPTION 'Only a recipient can assign assistants'; END IF;
    IF NOT public.can_access_suggestion(NEW.id) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    IF NEW.assigned_to IS NOT NULL THEN
      SELECT recipient_id INTO v_assistant_recipient FROM public.profiles WHERE user_id=NEW.assigned_to AND lower(coalesce(role,''))='assistant';
      IF NOT FOUND THEN RAISE EXCEPTION 'You can only assign an assistant'; END IF;
      SELECT lower(coalesce(role,'')), coalesce(can_assign_assistant,false) INTO v_role, v_can FROM public.profiles WHERE user_id=auth.uid();
      IF NOT v_can THEN RAISE EXCEPTION 'An admin has not granted you permission to assign assistants'; END IF;
      IF v_assistant_recipient IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'You can only assign your own assistants'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.enforce_assignment_permissions() OWNER TO postgres;
DROP TRIGGER IF EXISTS enforce_assignment_permissions ON public.suggestions;
CREATE TRIGGER enforce_assignment_permissions
  BEFORE UPDATE ON public.suggestions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_assignment_permissions();

NOTIFY pgrst, 'reload schema';

