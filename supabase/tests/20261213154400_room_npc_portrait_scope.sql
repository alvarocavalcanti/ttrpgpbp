BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);

-- Fixture: a channel with a GM, one member and a room. A room-scoped portrait
-- must stay on the message; only a channel-scoped portrait reaches the roster.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-000000000600', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'npcgm891@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'npcmem891@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code)
VALUES ('00000000-0000-0000-0000-000000000610', 'NPC Portraits', '00000000-0000-0000-0000-000000000600', 'aabbcc78');

INSERT INTO channel_members (id, channel_id, user_id, character_name, last_read_at)
VALUES
  ('00000000-0000-0000-0000-000000000620', '00000000-0000-0000-0000-000000000610', '00000000-0000-0000-0000-000000000600', 'GM', now()),
  ('00000000-0000-0000-0000-000000000621', '00000000-0000-0000-0000-000000000610', '00000000-0000-0000-0000-000000000601', 'P1', now());

INSERT INTO sub_channels (id, channel_id, name, created_by)
VALUES ('00000000-0000-0000-0000-000000000630', '00000000-0000-0000-0000-000000000610', 'Villain Lair', '00000000-0000-0000-0000-000000000600');

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000600', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000600","role":"authenticated"}', true);

-- New NPC introduced in a room with a room-scoped portrait.
SELECT send_message(
  '00000000-0000-0000-0000-000000000610',
  'A figure steps out of the dark.',
  'npc',
  NULL, NULL, NULL,
  'Villain',
  '00000000-0000-0000-0000-000000000610/rooms/00000000-0000-0000-0000-000000000630/npc/11111111-1111-1111-1111-111111111111.jpg',
  NULL,
  '00000000-0000-0000-0000-000000000630'
);

SELECT is(
  (SELECT avatar_url FROM channel_npcs WHERE channel_id = '00000000-0000-0000-0000-000000000610' AND name = 'Villain'),
  '',
  'A room-scoped portrait is not promoted into the channel-wide NPC roster'
);

SELECT results_eq(
  $$SELECT npc_avatar_url FROM messages WHERE npc_name = 'Villain'$$,
  $$VALUES ('00000000-0000-0000-0000-000000000610/rooms/00000000-0000-0000-0000-000000000630/npc/11111111-1111-1111-1111-111111111111.jpg'::text)$$,
  'The room message keeps its room-scoped portrait'
);

-- A second message for the same NPC, now with a channel-readable portrait: the
-- roster's empty value is "no portrait", so the supplied one is used and fills
-- the roster (a non-empty roster would still win).
SELECT send_message(
  '00000000-0000-0000-0000-000000000610',
  'The villain returns.',
  'npc',
  NULL, NULL, NULL,
  'Villain',
  '00000000-0000-0000-0000-000000000610/npc/44444444-4444-4444-4444-444444444444.jpg'
);

SELECT results_eq(
  $$SELECT npc_avatar_url FROM messages WHERE content = 'The villain returns.'$$,
  $$VALUES ('00000000-0000-0000-0000-000000000610/npc/44444444-4444-4444-4444-444444444444.jpg'::text)$$,
  'An empty roster portrait does not discard the supplied portrait'
);

SELECT is(
  (SELECT avatar_url FROM channel_npcs WHERE channel_id = '00000000-0000-0000-0000-000000000610' AND name = 'Villain'),
  '00000000-0000-0000-0000-000000000610/npc/44444444-4444-4444-4444-444444444444.jpg',
  'A channel-readable portrait fills the empty roster'
);

-- New NPC introduced in Main with a channel-scoped portrait still reaches the
-- roster, so the roster keeps working for normal uploads.
SELECT send_message(
  '00000000-0000-0000-0000-000000000610',
  'The guide waves.',
  'npc',
  NULL, NULL, NULL,
  'Guide',
  '00000000-0000-0000-0000-000000000610/npc/22222222-2222-2222-2222-222222222222.jpg'
);

SELECT is(
  (SELECT avatar_url FROM channel_npcs WHERE channel_id = '00000000-0000-0000-0000-000000000610' AND name = 'Guide'),
  '00000000-0000-0000-0000-000000000610/npc/22222222-2222-2222-2222-222222222222.jpg',
  'A channel-scoped portrait is still promoted into the roster'
);

-- Reusing the roster NPC in a room wins over the supplied portrait, so a
-- room-only path can never replace the channel-readable default.
SELECT send_message(
  '00000000-0000-0000-0000-000000000610',
  'The guide steps into the room.',
  'npc',
  NULL, NULL, NULL,
  'Guide',
  '00000000-0000-0000-0000-000000000610/rooms/00000000-0000-0000-0000-000000000630/npc/33333333-3333-3333-3333-333333333333.jpg',
  NULL,
  '00000000-0000-0000-0000-000000000630'
);

SELECT results_eq(
  $$SELECT npc_avatar_url FROM messages WHERE content = 'The guide steps into the room.'$$,
  $$VALUES ('00000000-0000-0000-0000-000000000610/npc/22222222-2222-2222-2222-222222222222.jpg'::text)$$,
  'Reusing a roster NPC keeps its channel-readable portrait'
);

SELECT is(
  (SELECT avatar_url FROM channel_npcs WHERE channel_id = '00000000-0000-0000-0000-000000000610' AND name = 'Guide'),
  '00000000-0000-0000-0000-000000000610/npc/22222222-2222-2222-2222-222222222222.jpg',
  'Reusing the NPC does not overwrite the roster portrait'
);

SELECT * FROM finish();
ROLLBACK;
