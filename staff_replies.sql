-- ============================================================
-- Staff replies to management
-- ============================================================
-- Run this once in Supabase -> SQL Editor.
-- Lets a staff member reply to an existing suggestion using only
-- their reference number (no login required), and lets management
-- see those replies in the same conversation.
-- ============================================================

CREATE OR REPLACE FUNCTION public.reply_to_suggestion(
  p_reference_number text,
  p_response_text text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_suggestion_id uuid;
  v_response_id uuid;
  v_text text := btrim(coalesce(p_response_text, ''));
BEGIN
  IF v_text = '' THEN
    RAISE EXCEPTION 'Reply cannot be empty'; 
  END IF;

  IF length(v_text) > 2000 THEN
    RAISE EXCEPTION 'Reply is too long'; 
  END IF;

  SELECT id INTO v_suggestion_id
  FROM public.suggestions
  WHERE upper(reference_number) = upper(btrim(coalesce(p_reference_number, '')));

  IF v_suggestion_id IS NULL THEN
    RAISE EXCEPTION 'Suggestion not found';
  END IF;

  INSERT INTO public.responses (suggestion_id, admin_id, response_text, decision)
  VALUES (v_suggestion_id, NULL, v_text, NULL)
  RETURNING id INTO v_response_id;

  UPDATE public.suggestions    
  SET updated_at = now()   
  WHERE id = v_suggestion_id;   

  RETURN v_response_id;
END;
$$;

ALTER FUNCTION public.reply_to_suggestion(text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reply_to_suggestion(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.reply_to_suggestion(text, text) TO anon, authenticated;
