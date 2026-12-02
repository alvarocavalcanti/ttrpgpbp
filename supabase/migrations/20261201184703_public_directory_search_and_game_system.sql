-- #856: the anonymous directory projection gains search and the game system.
--
-- Two UX gaps found in the S6 audit (#777): a signed-out visitor could not
-- search /directory, and its cards could not name the game system. The data
-- contract was the cause — the projection returned name + description only —
-- so the RPC is widened here rather than filtering a page of rows in the
-- browser (which would only search what had already been scrolled into view).
--
-- Boundary review (see 20261015164136_public_channels_anon_directory.sql):
--   * `game_system` is already public: get_public_channel_anon returns it on
--     every shareable /game/:id page (20261022203211). Exposing it on the list
--     leaks nothing that a visitor cannot already read one click later.
--   * Member count, activity timestamps, ids, and member identities stay out,
--     exactly as before. The pgTAP file pins that.
--   * Role-agnostic and SECURITY DEFINER, so anon still needs EXECUTE and
--     nothing else. The grant-sweep allowlist keeps it a reviewed exception.
--
-- The signature changes (a new leading p_search), so CREATE OR REPLACE alone
-- would leave the old two-argument function in place. A deployed bundle then
-- posts named arguments ({"p_limit":20,"p_offset":0}) that match both
-- overloads by name, and PostgREST answers PGRST203 instead of a page of
-- games. Drop the old signature explicitly; `supabase db push` runs each
-- migration in one transaction, so there is no window in which the function
-- is missing.

DROP FUNCTION IF EXISTS public.list_public_channels_anon(INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.list_public_channels_anon(
  p_search TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (name TEXT, description TEXT, game_system TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH search AS (
    -- Visitor text is a literal, not a pattern: escape LIKE's metacharacters
    -- so '100%' does not match every game with "100" in it and '_' is not a
    -- one-character wildcard. Backslash first, or the escapes escape each other.
    SELECT replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') AS term
  )
  SELECT c.name, c.description, c.game_system
  FROM channels c, search s
  WHERE c.join_mode = 'approval'
    AND NOT c.is_archived
    -- Same free-text fields as the signed-in Discover RPC: name, description,
    -- or game system. A blank search (NULL, '', or spaces) matches everything.
    -- The system is matched by its stored id, not the label the card prints
    -- ('shadowdark', not 'Shadowdark'); the label lives in the app, so mapping
    -- it here would duplicate that list in SQL.
    AND (
      NULLIF(s.term, '') IS NULL
      OR c.name ILIKE '%' || s.term || '%'
      OR c.description ILIKE '%' || s.term || '%'
      OR c.game_system ILIKE '%' || s.term || '%'
    )
  -- Matches list_public_channels and the partial index added in
  -- 20261015105029_public_channels_directory_index.sql.
  ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC
  -- A NULL p_limit must not become LIMIT ALL: default to the page size and cap
  -- it, mirroring the signed-in discovery RPC.
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 0), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

-- The deliberate anon grant. EXECUTE only — no table or schema privilege.
REVOKE ALL ON FUNCTION public.list_public_channels_anon(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_channels_anon(TEXT, INTEGER, INTEGER)
  TO anon, authenticated, service_role;
