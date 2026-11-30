CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND lower(coalesce(role, '')) IN ('admin', 'superadmin')
  );
$$;

ALTER FUNCTION public.is_admin() OWNER TO postgres;

DROP POLICY IF EXISTS "Allow all operations on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update profiles" ON public.profiles;

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admins can update profiles" ON public.profiles
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Admins can update all suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Admins can view all suggestions" ON public.suggestions;

CREATE POLICY "Admins can view all suggestions" ON public.suggestions
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admins can update all suggestions" ON public.suggestions
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert responses" ON public.responses;
DROP POLICY IF EXISTS "Admins can view all responses" ON public.responses;

CREATE POLICY "Admins can insert responses" ON public.responses
  FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admins can view all responses" ON public.responses
  FOR SELECT USING (public.is_admin());

REVOKE SELECT ON public.suggestions FROM anon;

GRANT SELECT (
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
) ON public.suggestions TO anon;
