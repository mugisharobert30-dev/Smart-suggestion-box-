-- Interim open assignment (superseded by assistants.sql / recipient_role.sql when used)
-- Kept for SQL ordering compatibility.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_assign boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.can_assign_tasks()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid()
      AND (
        lower(coalesce(role,'')) = 'superadmin'
        OR (lower(coalesce(role,'')) = 'admin' AND coalesce(can_assign, false))
      )
  );
$$;

ALTER FUNCTION public.can_assign_tasks() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_assign_tasks() FROM public;
GRANT EXECUTE ON FUNCTION public.can_assign_tasks() TO authenticated;

NOTIFY pgrst, 'reload schema';
