-- Route suggestions to specific management team members
-- Run after staff_replies.sql / full_integration.sql

ALTER TABLE public.suggestions
  ADD COLUMN IF NOT EXISTS directed_to uuid[] NULL,
  ADD COLUMN IF NOT EXISTS directed_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS suggestions_directed_to_gin ON public.suggestions USING gin (directed_to);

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
        public.is_admin()
        OR COALESCE(cardinality(s.directed_to), 0) = 0
        OR auth.uid() = ANY (s.directed_to)
      )
  );
$$;

ALTER FUNCTION public.can_access_suggestion(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_access_suggestion(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.can_access_suggestion(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_management_team()
RETURNS TABLE (user_id uuid, display_name text, role text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.user_id, p.display_name, lower(coalesce(p.role, 'admin')) as role
  FROM public.profiles p
  WHERE lower(coalesce(p.role, '')) IN ('admin', 'superadmin')
  ORDER BY CASE WHEN lower(coalesce(p.role,''))='superadmin' THEN 0 ELSE 1 END, coalesce(p.display_name, p.user_id::text);
$$;

ALTER FUNCTION public.list_management_team() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.list_management_team() FROM public;
GRANT EXECUTE ON FUNCTION public.list_management_team() TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_suggestion_routing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_uid uuid;
BEGIN
  IF NEW.directed_to IS NOT NULL THEN
    SELECT array_agg(DISTINCT u ORDER BY u)
      INTO NEW.directed_to
    FROM unnest(NEW.directed_to) AS u
    WHERE u IS NOT NULL;
  END IF;

  IF COALESCE(cardinality(NEW.directed_to), 0) = 0 THEN
    NEW.directed_to := NULL;
  END IF;

  v_uid := auth.uid();
  v_role := lower(coalesce((SELECT role FROM public.profiles WHERE user_id = v_uid), ''));

  -- Staff insert path: validate selected recipients are admins/superadmins.
  IF current_user = 'authenticated' AND TG_OP = 'INSERT' AND NOT public.is_admin() THEN
    IF NEW.directed_to IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM unnest(NEW.directed_to) AS u
        LEFT JOIN public.profiles p ON p.user_id = u
        WHERE p.user_id IS NULL OR lower(coalesce(p.role, '')) NOT IN ('admin', 'superadmin')
      ) THEN
        RAISE EXCEPTION 'Invalid management recipient';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- Admin update path: only superadmin may change routing after submit.
  IF current_user = 'authenticated' AND TG_OP = 'UPDATE' AND NEW.directed_to IS DISTINCT FROM OLD.directed_to THEN
    IF v_role <> 'superadmin' THEN
      RAISE EXCEPTION 'Only a superadmin can change routing';
    END IF;
    IF NEW.directed_to IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM unnest(NEW.directed_to) AS u
        LEFT JOIN public.profiles p ON p.user_id = u
        WHERE p.user_id IS NULL OR lower(coalesce(p.role, '')) NOT IN ('admin', 'superadmin')
      ) THEN
        RAISE EXCEPTION 'Invalid management recipient';
      END IF;
    END IF;
    NEW.directed_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_suggestion_routing ON public.suggestions;
CREATE TRIGGER enforce_suggestion_routing
  BEFORE INSERT OR UPDATE ON public.suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_suggestion_routing();

DROP VIEW IF EXISTS public.management_suggestions CASCADE;
CREATE VIEW public.management_suggestions AS
SELECT
  s.id,
  s.reference_number,
  s.title,
  s.description,
  s.category,
  s.anonymous,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_id END AS submitter_id,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_name END AS submitter_name,
  CASE WHEN s.anonymous THEN NULL ELSE s.submitter_email END AS submitter_email,
  s.status,
  s.priority,
  s.attachment_path,
  s.assigned_to,
  s.assigned_at,
  s.assigned_by,
  s.directed_to,
  s.directed_at,
  s.needs_staff_reply,
  s.needs_management_reply,
  s.closed_at,
  s.resolution_summary,
  s.created_at,
  s.updated_at,
  s.pending_staff_messages,
  s.pending_management_messages
FROM public.suggestions s
WHERE public.can_access_suggestion(s.id);

GRANT SELECT ON public.management_suggestions TO authenticated;

DROP POLICY IF EXISTS "Admins can view all suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Management can view all suggestions" ON public.suggestions;
CREATE POLICY "Management can view all suggestions" ON public.suggestions
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view all responses" ON public.responses;
DROP POLICY IF EXISTS "Management can view responses" ON public.responses;
CREATE POLICY "Management can view responses" ON public.responses
  FOR SELECT USING (public.can_access_suggestion(suggestion_id));

DROP POLICY IF EXISTS "Admins can insert responses" ON public.responses;
DROP POLICY IF EXISTS "Management can insert responses" ON public.responses;
CREATE POLICY "Management can insert responses" ON public.responses
  FOR INSERT WITH CHECK (public.is_admin() AND public.can_access_suggestion(suggestion_id));

-- Notifications: add recipient_user_id for routing
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS recipient_user_id uuid NULL;

CREATE INDEX IF NOT EXISTS notifications_recipient_user_id_idx
  ON public.notifications (recipient_user_id, recipient_role, read, created_at DESC);

-- Replace notify() to route directed suggestions to selected admins
CREATE OR REPLACE FUNCTION public.notify(
  p_recipient_role text,
  p_suggestion_id uuid,
  p_message text,
  p_dedup_key text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reference text;
  v_has_dedup boolean;
  v_dedup_key text := NULLIF(trim(COALESCE(p_dedup_key, '')), '');
  v_directed uuid[];
  v_uid uuid;
BEGIN
  IF to_regclass('public.notifications') IS NULL THEN
    RETURN;
  END IF;

  SELECT reference_number, directed_to
  INTO v_reference, v_directed
  FROM public.suggestions
  WHERE id = p_suggestion_id;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'notifications'
      AND column_name = 'dedup_key'
  ) INTO v_has_dedup;

  IF p_recipient_role = 'management' AND COALESCE(cardinality(v_directed), 0) > 0 THEN
    FOREACH v_uid IN ARRAY v_directed LOOP
      IF v_has_dedup AND v_dedup_key IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.notifications n
          WHERE n.recipient_user_id = v_uid AND n.dedup_key = v_dedup_key
        ) THEN
          INSERT INTO public.notifications (recipient_role, recipient_user_id, suggestion_id, reference_number, message, dedup_key)
          VALUES ('management', v_uid, p_suggestion_id, v_reference, p_message, v_dedup_key);
        END IF;
      ELSE
        INSERT INTO public.notifications (recipient_role, recipient_user_id, suggestion_id, reference_number, message)
        VALUES ('management', v_uid, p_suggestion_id, v_reference, p_message);
      END IF;
    END LOOP;
    RETURN;
  END IF;

  IF v_has_dedup AND v_dedup_key IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.recipient_role = p_recipient_role AND n.dedup_key = v_dedup_key
    ) THEN
      RETURN;
    END IF;
    INSERT INTO public.notifications (recipient_role, suggestion_id, reference_number, message, dedup_key)
    VALUES (p_recipient_role, p_suggestion_id, v_reference, p_message, v_dedup_key);
  ELSE
    INSERT INTO public.notifications (recipient_role, suggestion_id, reference_number, message)
    VALUES (p_recipient_role, p_suggestion_id, v_reference, p_message);
  END IF;
END;
$$;

DROP POLICY IF EXISTS "Admins can manage notifications" ON public.notifications;
DROP POLICY IF EXISTS "Management can manage notifications" ON public.notifications;
CREATE POLICY "Management can manage notifications" ON public.notifications
  FOR ALL
  USING (
    public.is_admin()
    AND (recipient_user_id IS NULL OR recipient_user_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    AND (recipient_user_id IS NULL OR recipient_user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.mark_management_notifications_read()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.notifications
  SET read = true
  WHERE recipient_role = 'management'
    AND read = false
    AND (recipient_user_id IS NULL OR recipient_user_id = auth.uid());
END;
$$;

ALTER FUNCTION public.mark_management_notifications_read() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.mark_management_notifications_read() FROM public;
GRANT EXECUTE ON FUNCTION public.mark_management_notifications_read() TO authenticated;

NOTIFY pgrst, 'reload schema';
