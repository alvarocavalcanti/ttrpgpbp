-- #902: require the application answer whenever the listing has a non-empty
-- application_prompt. Prompt-less listings keep accepting NULL/blank answers.
-- Recreates request_to_join_channel in place so its grants are preserved.

CREATE OR REPLACE FUNCTION public.request_to_join_channel(
  p_channel_id UUID,
  p_character_name TEXT,
  p_message TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_channel RECORD;
  v_name TEXT;
  v_message TEXT;
  v_request_id UUID;
  -- ponytail: reuse channel_join_failures as an application-attempt throttle
  -- (same per-user/channel windowed counter join_channel uses for password
  -- attempts); swap for a dedicated table only if the two throttles need to
  -- diverge.
  v_max_attempts INTEGER := 5;
  v_window INTERVAL := interval '10 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF is_suspended(v_uid) THEN
    RAISE EXCEPTION 'Account suspended.';
  END IF;

  SELECT * INTO v_channel FROM channels WHERE id = p_channel_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Channel not found.';
  END IF;
  IF v_channel.join_mode <> 'approval' THEN
    RAISE EXCEPTION 'This channel is not accepting applications.';
  END IF;
  IF v_channel.is_archived THEN
    RAISE EXCEPTION 'This channel is archived and is not accepting applications.';
  END IF;
  IF v_channel.gm_id = v_uid THEN
    RAISE EXCEPTION 'You already run this channel.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM channel_members cm
    WHERE cm.channel_id = p_channel_id AND cm.user_id = v_uid AND cm.is_blocked
  ) THEN
    RAISE EXCEPTION 'You cannot apply to this channel.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM channel_members cm
    WHERE cm.channel_id = p_channel_id AND cm.user_id = v_uid AND NOT cm.is_blocked
  ) THEN
    RAISE EXCEPTION 'You are already a member of this channel.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM channel_join_failures
    WHERE user_id = v_uid AND channel_id = p_channel_id
      AND window_start > now() - v_window
      AND fail_count >= v_max_attempts
  ) THEN
    RAISE EXCEPTION 'Too many applications. Try again later.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM channel_join_requests
    WHERE channel_id = p_channel_id AND user_id = v_uid AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'You already have a pending application for this channel.';
  END IF;

  v_name := LEFT(btrim(COALESCE(p_character_name, '')), 20);
  IF v_name = '' THEN
    RAISE EXCEPTION 'Enter a character name.';
  END IF;
  v_message := NULLIF(regexp_replace(p_message, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  IF NULLIF(regexp_replace(v_channel.application_prompt, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '') IS NOT NULL
    AND v_message IS NULL THEN
    RAISE EXCEPTION 'Enter an answer to the application question.';
  END IF;
  IF v_message IS NOT NULL AND char_length(v_message) > 1000 THEN
    RAISE EXCEPTION 'Your answer is too long (max 1000 characters).';
  END IF;

  INSERT INTO channel_join_requests (channel_id, user_id, character_name, message)
  VALUES (p_channel_id, v_uid, v_name, v_message)
  RETURNING id INTO v_request_id;

  -- Count the attempt for throttling (rolling window, mirrors join_channel).
  INSERT INTO channel_join_failures (user_id, channel_id, window_start, fail_count)
  VALUES (v_uid, p_channel_id, now(), 1)
  ON CONFLICT (user_id, channel_id) DO UPDATE SET
    window_start = CASE
      WHEN channel_join_failures.window_start < now() - v_window THEN now()
      ELSE channel_join_failures.window_start
    END,
    fail_count = CASE
      WHEN channel_join_failures.window_start < now() - v_window THEN 1
      ELSE channel_join_failures.fail_count + 1
    END;

  RETURN v_request_id;
END;
$$;
