-- #902: application answer is required only when the listing has a non-empty
-- application prompt. Covers prompted rejections, prompted acceptance,
-- unchanged 1000-character cap, and prompt-less acceptance.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-0000000902a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gm902@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000902b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'app1-902@test.com', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-0000000902b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'app2-902@test.com', '', now(), '{}', '{}', now(), now());

INSERT INTO channels (id, name, gm_id, invite_code, join_mode, description, constraints, application_prompt)
VALUES
  ('00000000-0000-0000-0000-0000000902c1', 'Prompted Game', '00000000-0000-0000-0000-0000000902a1', 'a0902001', 'approval', 'A weekly campaign.', 'Be kind.', 'Why do you want to join?'),
  ('00000000-0000-0000-0000-0000000902c2', 'Promptless Game', '00000000-0000-0000-0000-0000000902a1', 'a0902002', 'approval', 'A weekly campaign.', 'Be kind.', NULL),
  ('00000000-0000-0000-0000-0000000902c3', 'Blank Prompt Game', '00000000-0000-0000-0000-0000000902a1', 'a0902003', 'approval', 'A weekly campaign.', 'Be kind.', E'\t');

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;

SET LOCAL ROLE authenticated;

-- Applicant 1: rejections on the prompted channel, then acceptance paths.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000902b1', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000902b1","role":"authenticated"}', true);

SELECT throws_ok(
  $$SELECT request_to_join_channel('00000000-0000-0000-0000-0000000902c1', 'Aria', NULL)$$,
  'P0001',
  'Enter an answer to the application question.',
  'A prompted channel rejects a missing answer'
);

SELECT throws_ok(
  $$SELECT request_to_join_channel('00000000-0000-0000-0000-0000000902c1', 'Aria', '   ')$$,
  'P0001',
  'Enter an answer to the application question.',
  'A prompted channel rejects a whitespace-only answer'
);

SELECT throws_ok(
  $$SELECT request_to_join_channel('00000000-0000-0000-0000-0000000902c1', 'Aria', E'\t')$$,
  'P0001',
  'Enter an answer to the application question.',
  'A prompted channel rejects a tab-only answer'
);

SELECT ok(
  request_to_join_channel('00000000-0000-0000-0000-0000000902c1', 'Aria', 'I love weekly games.') IS NOT NULL,
  'A prompted channel accepts a non-empty answer'
);

SELECT ok(
  request_to_join_channel('00000000-0000-0000-0000-0000000902c2', 'Aria', NULL) IS NOT NULL,
  'A prompt-less channel still accepts a missing answer'
);

SELECT ok(
  (SELECT message IS NULL FROM channel_join_requests
    WHERE channel_id = '00000000-0000-0000-0000-0000000902c2'
      AND user_id = '00000000-0000-0000-0000-0000000902b1'),
  'A prompt-less missing answer is stored as NULL'
);

SELECT ok(
  request_to_join_channel('00000000-0000-0000-0000-0000000902c3', 'Aria', NULL) IS NOT NULL,
  'A tab-only prompt is treated as no prompt'
);

-- Applicant 2: the 1000-character cap stays in force when prompted.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000902b2', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000902b2","role":"authenticated"}', true);

SELECT throws_ok(
  $$SELECT request_to_join_channel('00000000-0000-0000-0000-0000000902c1', 'Borin', repeat('x', 1001))$$,
  'P0001',
  'Your answer is too long (max 1000 characters).',
  'A prompted channel keeps the 1000-character answer cap'
);

SELECT ok(
  request_to_join_channel('00000000-0000-0000-0000-0000000902c2', 'Borin', '   ') IS NOT NULL,
  'A prompt-less channel still accepts a whitespace-only answer'
);

SELECT ok(
  (SELECT message IS NULL FROM channel_join_requests
    WHERE channel_id = '00000000-0000-0000-0000-0000000902c2'
      AND user_id = '00000000-0000-0000-0000-0000000902b2'),
  'A prompt-less whitespace-only answer is stored as NULL'
);

SELECT * FROM finish();
ROLLBACK;
