BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);

-- Fixture: one channel with a GM, an invited member (A), a member who is not
-- invited (B), and a non-member. Rooms cover every audience.
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gm891@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a891@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b891@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider891@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code)
VALUES ('00000000-0000-0000-0000-000000000510', 'Room Images', '00000000-0000-0000-0000-000000000500', 'abcdef34');

INSERT INTO channel_members (id, channel_id, user_id, character_name, last_read_at)
VALUES
  ('00000000-0000-0000-0000-000000000520', '00000000-0000-0000-0000-000000000510', '00000000-0000-0000-0000-000000000500', 'GM', now()),
  ('00000000-0000-0000-0000-000000000521', '00000000-0000-0000-0000-000000000510', '00000000-0000-0000-0000-000000000501', 'A', now()),
  ('00000000-0000-0000-0000-000000000522', '00000000-0000-0000-0000-000000000510', '00000000-0000-0000-0000-000000000502', 'B', now());

INSERT INTO sub_channels (id, channel_id, name, created_by, visibility)
VALUES
  ('00000000-0000-0000-0000-000000000530', '00000000-0000-0000-0000-000000000510', 'Everyone', '00000000-0000-0000-0000-000000000500', 'all'),
  ('00000000-0000-0000-0000-000000000531', '00000000-0000-0000-0000-000000000510', 'GM Only', '00000000-0000-0000-0000-000000000500', 'gm'),
  ('00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000510', 'Invited', '00000000-0000-0000-0000-000000000500', 'private');

INSERT INTO sub_channel_members (sub_channel_id, user_id, added_by)
VALUES ('00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000500');

-- A second channel B is also a member of, with a room of its own. Used to prove
-- a path cannot pair this channel with another channel's room.
INSERT INTO channels (id, name, gm_id, invite_code)
VALUES ('00000000-0000-0000-0000-000000000540', 'Other Channel', '00000000-0000-0000-0000-000000000500', 'abcdef56');

INSERT INTO channel_members (id, channel_id, user_id, character_name, last_read_at)
VALUES ('00000000-0000-0000-0000-000000000523', '00000000-0000-0000-0000-000000000540', '00000000-0000-0000-0000-000000000502', 'B', now());

INSERT INTO sub_channels (id, channel_id, name, created_by, visibility)
VALUES ('00000000-0000-0000-0000-000000000550', '00000000-0000-0000-0000-000000000540', 'Everyone', '00000000-0000-0000-0000-000000000500', 'all');

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;

-- The write guard trigger requires uploads to be enabled; toggle before SET ROLE
-- because authenticated cannot write app_settings.
UPDATE app_settings SET value = 'true' WHERE key = 'image_uploading_enabled';

-- Fixture objects: one Main image, one per room, and one with a malformed room
-- segment (must be invisible to everyone).
INSERT INTO storage.objects (bucket_id, name, owner, owner_id, metadata)
VALUES
  ('images', '00000000-0000-0000-0000-000000000510/message/main.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000530/message/all.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000531/message/gm.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000532/message/private.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', '00000000-0000-0000-0000-000000000510/rooms/not-a-uuid/message/malformed.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000550/message/cross.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb),
  ('images', 'not-a-channel/message/orphan.jpg', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500',
   '{"mimetype":"image/jpeg","size":1024}'::jsonb);

-- === Read gating (storage.objects SELECT policy) ===
GRANT ALL ON ALL TABLES IN SCHEMA storage TO authenticated;
SET LOCAL ROLE authenticated;

-- Member B: every Main/everyone-room image, nothing restricted.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000502', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000502","role":"authenticated"}', true);
SELECT results_eq(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/%' ORDER BY name$$,
  $$VALUES
      ('00000000-0000-0000-0000-000000000510/message/main.jpg'::text),
      ('00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000530/message/all.jpg'::text)$$,
  'Member B sees Main and the everyone-room image, nothing else'
);

SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000531/%'$$,
  'Member B cannot read the GM-only room image'
);

SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000532/%'$$,
  'Member B cannot read the invited-room image'
);

SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name = '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000550/message/cross.jpg'$$,
  'A path pairing this channel with another channel''s room is unreadable'
);

SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE 'not-a-channel/%'$$,
  'A non-UUID first segment is hidden instead of raising'
);

-- Invited member A reads the private room image.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000501', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000501","role":"authenticated"}', true);
SELECT results_eq(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000532/%'$$,
  $$VALUES ('00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000532/message/private.jpg'::text)$$,
  'Invited member reads the invited-room image'
);

-- GM: every valid room image; the malformed path stays invisible.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000500', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000500","role":"authenticated"}', true);
SELECT results_eq(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/%' ORDER BY name$$,
  $$VALUES
      ('00000000-0000-0000-0000-000000000510/message/main.jpg'::text),
      ('00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000530/message/all.jpg'::text),
      ('00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000531/message/gm.jpg'::text),
      ('00000000-0000-0000-0000-000000000510/rooms/00000000-0000-0000-0000-000000000532/message/private.jpg'::text)$$,
  'GM sees every well-formed room image'
);

SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/rooms/not-a-uuid/%'$$,
  'A malformed room segment is unreadable even to the GM'
);

-- Non-member sees nothing.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000503', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000503","role":"authenticated"}', true);
SELECT is_empty(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/%'$$,
  'A non-member cannot read any channel image'
);

-- A visibility change applies immediately: flipping the everyone room to GM
-- hides its image from member B.
SET LOCAL ROLE postgres;
UPDATE sub_channels SET visibility = 'gm' WHERE id = '00000000-0000-0000-0000-000000000530';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000502', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000502","role":"authenticated"}', true);
SELECT results_eq(
  $$SELECT name FROM storage.objects WHERE bucket_id = 'images' AND name LIKE '00000000-0000-0000-0000-000000000510/%'$$,
  $$VALUES ('00000000-0000-0000-0000-000000000510/message/main.jpg'::text)$$,
  'A room flipped to GM-only hides its image from member B'
);

SELECT * FROM finish();
ROLLBACK;
