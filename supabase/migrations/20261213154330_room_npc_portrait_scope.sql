-- #891 review: a room-scoped NPC portrait must not become the channel-wide
-- roster default.
--
-- `send_message` snapshots a new NPC into `channel_npcs`, and the roster is
-- channel-wide. Now that a portrait uploaded inside a room lives under
-- `{channel}/rooms/{roomId}/npc/`, copying that path into the roster would hand
-- members outside the room a portrait they cannot read — a later Main message
-- reusing the NPC would show a broken image. Keep the room portrait on the
-- message (the conversation that can see it) and store the roster's legal
-- "unset" value instead (`''`, see 20260907094614). Reusing the NPC elsewhere
-- then falls back to a readable icon or a freshly chosen portrait.
--
-- Body copied from 20261113115145 with only the NPC roster avatar changed and
-- the room-path detection added. Same signature, so the ACL is preserved.

CREATE OR REPLACE FUNCTION public.send_message(
  p_channel_id UUID,
  p_content TEXT,
  p_type TEXT DEFAULT 'regular',
  p_reply_to UUID DEFAULT NULL,
  p_whisper_to UUID DEFAULT NULL,
  p_active_player_ids UUID[] DEFAULT NULL,
  p_npc_name TEXT DEFAULT NULL,
  p_npc_avatar_url TEXT DEFAULT NULL,
  p_client_request_id UUID DEFAULT NULL,
  p_sub_channel_id UUID DEFAULT NULL,
  p_emphasize_last_paragraph BOOLEAN DEFAULT true
)
RETURNS TABLE (message_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg_id UUID;
  v_mention_ids UUID[];
  v_content TEXT;
  v_npc_name TEXT := NULL;
  v_npc_avatar_url TEXT := NULL;
  v_npc_roster_avatar TEXT := NULL;
  v_existing_msg UUID;
  v_member_exists BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF is_suspended(v_uid) THEN
    RAISE EXCEPTION 'Account suspended.';
  END IF;

  -- Idempotent retry.
  IF p_client_request_id IS NOT NULL THEN
    SELECT id INTO v_existing_msg
    FROM messages
    WHERE client_request_id = p_client_request_id
      AND channel_id = p_channel_id
      AND sender_id = v_uid;
    IF FOUND THEN
      RETURN QUERY SELECT v_existing_msg;
      RETURN;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM channels WHERE id = p_channel_id) THEN
    RAISE EXCEPTION 'Channel not found';
  END IF;

  IF EXISTS (SELECT 1 FROM channels WHERE id = p_channel_id AND is_archived) THEN
    RAISE EXCEPTION 'This channel is archived and can no longer receive messages.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM channel_members
    WHERE channel_id = p_channel_id AND user_id = v_uid AND is_blocked = false
  ) INTO v_member_exists;
  IF NOT v_member_exists THEN
    RAISE EXCEPTION 'You are not a member of this channel.';
  END IF;

  -- The room, when given, must belong to this channel.
  IF p_sub_channel_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM sub_channels
    WHERE id = p_sub_channel_id AND channel_id = p_channel_id
  ) THEN
    RAISE EXCEPTION 'Room not found in this channel.';
  END IF;

  -- Type authorization: scene / NPC are GM-only.
  IF p_type NOT IN ('regular', 'scene', 'npc') THEN
    RAISE EXCEPTION 'Invalid message type.';
  END IF;
  IF p_type IN ('scene', 'npc') AND NOT is_channel_gm(p_channel_id) THEN
    RAISE EXCEPTION 'Only the GM can send % messages.', p_type;
  END IF;

  -- Content limits: trim and cap.
  v_content := trim(p_content);
  IF v_content = '' THEN
    RAISE EXCEPTION 'Message cannot be empty.';
  END IF;
  IF char_length(v_content) > 4000 THEN
    RAISE EXCEPTION 'Message is too long (max 4000 characters).';
  END IF;

  -- Reply target must exist, not be deleted, and live in the same room.
  IF p_reply_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM messages
    WHERE id = p_reply_to AND channel_id = p_channel_id AND NOT is_deleted
      AND sub_channel_id IS NOT DISTINCT FROM p_sub_channel_id
  ) THEN
    RAISE EXCEPTION 'Reply target is not in this room.';
  END IF;

  -- Whisper target must be an active (non-blocked, non-suspended) member.
  IF p_whisper_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM channel_members
    WHERE channel_id = p_channel_id AND user_id = p_whisper_to
      AND NOT is_blocked AND NOT is_suspended(p_whisper_to)
  ) THEN
    RAISE EXCEPTION 'Whisper target is not a member of this channel.';
  END IF;

  -- NPC: snapshot against the roster. An existing non-empty roster avatar wins;
  -- otherwise the message uses the supplied portrait. A room-scoped portrait
  -- stays on the message only, and the roster keeps its legal empty value
  -- ('' is "unset", see 20260907094614) so reusing the NPC elsewhere falls back
  -- instead of handing readers a path they cannot open.
  IF p_type = 'npc' THEN
    IF p_npc_name IS NULL OR trim(p_npc_name) = '' THEN
      RAISE EXCEPTION 'Enter an NPC name to speak as.';
    END IF;
    v_npc_name := LEFT(trim(p_npc_name), 40);
    SELECT avatar_url INTO v_npc_avatar_url
    FROM channel_npcs
    WHERE channel_id = p_channel_id AND name = v_npc_name;
    -- '' is a stored "no portrait", not a real one: treat it as absent so the
    -- portrait supplied for this message is not discarded.
    IF v_npc_avatar_url IS NULL OR v_npc_avatar_url = '' THEN
      v_npc_avatar_url := p_npc_avatar_url;
      v_npc_roster_avatar := CASE
        WHEN p_npc_avatar_url IS NULL THEN ''
        WHEN p_npc_avatar_url ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/rooms/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
          THEN ''
        ELSE p_npc_avatar_url
      END;
      -- Fill an empty roster; a non-empty one still wins (the WHERE also makes
      -- a concurrent fill take precedence).
      INSERT INTO channel_npcs (channel_id, name, avatar_url)
      VALUES (p_channel_id, v_npc_name, v_npc_roster_avatar)
      ON CONFLICT (channel_id, name) DO UPDATE
        SET avatar_url = EXCLUDED.avatar_url
        WHERE channel_npcs.avatar_url = '';
    END IF;
  END IF;

  -- Mention resolution is server-owned; @all is GM-only (checked inside).
  v_mention_ids := resolve_mention_user_ids(p_channel_id, v_content);

  -- Optionally flip active players in the same transaction (GM-only).
  IF p_active_player_ids IS NOT NULL THEN
    IF NOT is_channel_gm(p_channel_id) THEN
      RAISE EXCEPTION 'Only the GM can change active players.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM unnest(p_active_player_ids) AS t(uid)
      WHERE NOT EXISTS (
        SELECT 1 FROM channel_members
        WHERE channel_id = p_channel_id AND user_id = t.uid
          AND NOT is_blocked AND NOT is_suspended(t.uid)
      )
    ) THEN
      RAISE EXCEPTION 'Active player must be a member of this channel.';
    END IF;
    UPDATE channel_members SET is_active_player = false WHERE channel_id = p_channel_id;
    UPDATE channel_members SET is_active_player = true
    WHERE channel_id = p_channel_id AND user_id = ANY(p_active_player_ids);
  END IF;

  BEGIN
    INSERT INTO messages (
      channel_id, sender_id, type, content, reply_to, whisper_to,
      npc_name, npc_avatar_url, mention_user_ids, client_request_id, sub_channel_id,
      emphasize_last_paragraph
    )
    VALUES (
      p_channel_id, v_uid, p_type, v_content, p_reply_to, p_whisper_to,
      v_npc_name, v_npc_avatar_url,
      CASE WHEN array_length(v_mention_ids, 1) > 0 THEN v_mention_ids ELSE NULL END,
      p_client_request_id, p_sub_channel_id,
      -- Only a scene reads this; anything else stores the default so the column
      -- never carries a meaningless false.
      CASE WHEN p_type = 'scene' THEN COALESCE(p_emphasize_last_paragraph, true) ELSE true END
    )
    RETURNING id INTO v_msg_id;
  EXCEPTION WHEN unique_violation THEN
    -- Concurrent same-key call won the race; replay its row. If there is no
    -- key (or the row vanished), re-raise: never return a NULL id.
    IF p_client_request_id IS NULL THEN
      RAISE EXCEPTION 'Concurrent request conflict; please retry.';
    END IF;
    SELECT id INTO v_existing_msg
    FROM messages
    WHERE client_request_id = p_client_request_id
      AND channel_id = p_channel_id
      AND sender_id = v_uid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Concurrent request conflict; please retry.';
    END IF;
    RETURN QUERY SELECT v_existing_msg;
    RETURN;
  END;

  RETURN QUERY SELECT v_msg_id;
END;
$$;
