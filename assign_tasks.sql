-- ============================================================
-- Task assignment support
-- ============================================================
-- Run this once in Supabase -> SQL Editor after admin_management.sql
-- and fix_rls_recursion.sql.
-- It adds assignment fields to suggestions and makes sure deleting
-- an admin clears any tasks assigned to (or by) that admin.
-- ============================================================

ALTER TABLE public.suggestions
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS suggestions_assigned_to_idx ON public.suggestions (assigned_to);

-- Replace the delete function so it also clears assignment references.
CREATE OR REPLACE FUNCTION public.delete_admin_account(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_superadmin_count int;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only a superadmin can manage admins';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot delete your own account';
  END IF;

  SELECT lower(coalesce(role, '')) INTO v_role
  FROM public.profiles WHERE user_id = p_user_id;

  IF v_role IS NULL OR v_role NOT IN ('admin', 'superadmin') THEN
    RAISE EXCEPTION 'Admin account not found';
  END IF;

  IF v_role = 'superadmin' THEN
    SELECT count(*) INTO v_superadmin_count
    FROM public.profiles WHERE lower(role) = 'superadmin';
    IF v_superadmin_count <= 1 THEN
      RAISE EXCEPTION 'Cannot delete the last superadmin';
    END IF;
  END IF;

  UPDATE public.responses SET admin_id = auth.uid() WHERE admin_id = p_user_id;
  UPDATE public.suggestions SET submitter_id = NULL WHERE submitter_id = p_user_id;
  UPDATE public.suggestions
    SET assigned_to = NULL, assigned_at = NULL
    WHERE assigned_to = p_user_id;
  UPDATE public.suggestions
    SET assigned_by = NULL
    WHERE assigned_by = p_user_id;

  DELETE FROM public.profiles WHERE user_id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

ALTER FUNCTION public.delete_admin_account(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.delete_admin_account(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.delete_admin_account(uuid) TO authenticated;

-- Only a superadmin may assign or change an assignment.
CREATE OR REPLACE FUNCTION public.enforce_assignment_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only a superadmin can assign or change tasks';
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
