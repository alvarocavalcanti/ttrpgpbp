-- Seed data for help screenshots. Idempotent: safe to re-run (existing shot
-- users are reused, the screenshot channel is recreated fresh).
--
-- Usage:
--   PGPASSWORD=postgres psql -h 127.0.0.1 -p 54322 -U postgres -d postgres \
--     -f scripts/help-screenshots/seed.sql
--
-- Users, password `shots-pass-1`: shot.gm@local.test (GM of "The Sunless
-- Citadel"), shot.p1/p2/p3@local.test (players), shot.new@local.test (no
-- channels — for the empty lobby shot).
do $$
declare
  gm uuid; p1 uuid; p2 uuid; p3 uuid; fresh uuid; ch uuid; ch2 uuid;
begin
  -- Create any missing auth.users with a known password (idempotent).
  select id into gm from auth.users where email = 'shot.gm@local.test';
  if gm is null then
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, created_at, updated_at)
    values (gen_random_uuid(), 'authenticated', 'authenticated', 'shot.gm@local.test',
            crypt('shots-pass-1', gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', now(), now())
    returning id into gm;
  end if;

  select id into p1 from auth.users where email = 'shot.p1@local.test';
  if p1 is null then
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, created_at, updated_at)
    values (gen_random_uuid(), 'authenticated', 'authenticated', 'shot.p1@local.test',
            crypt('shots-pass-1', gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', now(), now())
    returning id into p1;
  end if;

  select id into p2 from auth.users where email = 'shot.p2@local.test';
  if p2 is null then
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, created_at, updated_at)
    values (gen_random_uuid(), 'authenticated', 'authenticated', 'shot.p2@local.test',
            crypt('shots-pass-1', gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', now(), now())
    returning id into p2;
  end if;

  select id into p3 from auth.users where email = 'shot.p3@local.test';
  if p3 is null then
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, created_at, updated_at)
    values (gen_random_uuid(), 'authenticated', 'authenticated', 'shot.p3@local.test',
            crypt('shots-pass-1', gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', now(), now())
    returning id into p3;
  end if;

  select id into fresh from auth.users where email = 'shot.new@local.test';
  if fresh is null then
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, created_at, updated_at)
    values (gen_random_uuid(), 'authenticated', 'authenticated', 'shot.new@local.test',
            crypt('shots-pass-1', gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', now(), now())
    returning id into fresh;
  end if;

  -- GoTrue refuses password logins for rows missing instance_id or with NULL
  -- token columns, so normalise every shot user (covers pre-existing rows too).
  update auth.users set
    instance_id = '00000000-0000-0000-0000-000000000000',
    confirmation_token = coalesce(confirmation_token, ''),
    recovery_token = coalesce(recovery_token, ''),
    email_change_token_new = coalesce(email_change_token_new, ''),
    email_change = coalesce(email_change, ''),
    phone_change = coalesce(phone_change, ''),
    phone_change_token = coalesce(phone_change_token, ''),
    email_change_token_current = coalesce(email_change_token_current, ''),
    reauthentication_token = coalesce(reauthentication_token, '')
  where email like 'shot.%@local.test';

  insert into public.profiles (id, display_name) values
    (gm,'Mira GM'),(p1,'Dorn'),(p2,'Kess'),(p3,'Pip'),(fresh,'Nova')
  on conflict (id) do update set display_name = excluded.display_name;

  -- Re-consent gate (#562): shot users must hold the current terms version
  -- or ProtectedRoute blocks the app (and captures) behind ReConsentGate.
  -- The terms guard trigger reverts direct writes, so flip the
  -- transaction-local confirmation flag first (the same mechanism
  -- confirm_terms() uses). Bump alongside CURRENT_TERMS_VERSION in
  -- src/features/auth/terms.ts.
  perform set_config('app.terms_confirmation', 'on', true);
  update public.profiles
  set terms_accepted_at = coalesce(terms_accepted_at, now()),
      terms_version = '2026-09-29'
  where id in (gm, p1, p2, p3, fresh);

  -- Recreate the screenshot channel so re-runs stay deterministic. Constrain
  -- by the fixture-only invite code too, so a real channel that happens to
  -- share the name is never deleted.
  delete from public.channels where name = 'The Sunless Citadel' and invite_code = 'A1B2C3D4';

  insert into public.channels (id, name, gm_id, invite_code, game_system, status_text, map_url, resources_url)
  values (gen_random_uuid(), 'The Sunless Citadel', gm, 'A1B2C3D4', 'shadowdark',
    '**Active Player:** Dorn — exploring the grove
⏳ Next session: Friday 20:00
🐉 The dragon whispers in dreams…',
    'https://example.com/map', 'https://example.com/resources')
  returning id into ch;

  insert into public.channel_members (channel_id, user_id, character_name, is_active_player, attributes, last_read_at) values
    (ch, gm, 'Mira GM', false, '{"STR":2,"DEX":1,"CON":2,"INT":0,"WIS":3,"CHA":1}', now() - interval '3 hours'),
    (ch, p1, 'Dorn', true, '{"STR":3,"DEX":0,"CON":2,"INT":-1,"WIS":1,"CHA":0}', now()),
    (ch, p2, 'Kess', false, '{"STR":0,"DEX":3,"CON":1,"INT":2,"WIS":0,"CHA":2}', now()),
    (ch, p3, 'Pip', false, '{"STR":-1,"DEX":2,"CON":0,"INT":3,"WIS":1,"CHA":1}', now());

  -- Campaign notes (#762): party notes fill the shared tab, plus one private
  -- character note and one GM note for the other scopes.
  insert into public.channel_notes (channel_id, author_id, scope, body, created_at, updated_at) values
    (ch, p1, 'party', 'The grove key is under the third stone by the old well. Don''t tell the Goblin King.', now() - interval '40 minutes', now() - interval '40 minutes'),
    (ch, p2, 'party', 'We still owe the innkeeper 20 gold. Remind me before we leave town.', now() - interval '30 minutes', now() - interval '30 minutes'),
    (ch, p1, 'character', 'I do not trust the talking owl. It knows my name.', now() - interval '20 minutes', now() - interval '20 minutes'),
    (ch, gm, 'gm', 'The Goblin King is a puppet. The real threat waits below the shaft and wears Mira''s face.', now() - interval '10 minutes', now() - interval '10 minutes');

  -- Rooms (#621): an OOC room, a Dice room, and a GM-only room, so the room bar
  -- and the manager render with real content.
  insert into public.sub_channels (id, channel_id, name, created_by, visibility) values
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', ch, 'OOC', gm, 'all'),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', ch, 'Dice', gm, 'all'),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', ch, 'GM Notes', gm, 'gm');

  insert into public.channel_npcs (channel_id, name, avatar_url) values
    (ch, 'Goblin King', 'https://game-icons.net/icons/ffffff/delapouite/originals/svg/delapouite-goblin-head.svg');

  insert into public.channel_safety_tools (channel_id, lines, veils) values (ch,
    'No harm to children or animals.', 'Torture, betrayal by trusted allies.');

  -- Dice history + favorite for the roller chip row (dice-panel capture):
  -- three seeded rolls give the roller recent chips, and the pinned
  -- favorite renders amber first. Rolls go first AND predate the other
  -- messages: the last_message trigger stamps insert order (not
  -- created_at), so inserting them last would leave a roll as the lobby
  -- preview. They sit above all other captures' viewports instead of
  -- inside them.
  insert into public.messages (id, channel_id, sender_id, type, content, created_at) values
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', ch, gm, 'dice_roll', 'Rolled 2d6: 3 + 5 = **8**', now() - interval '5 hours'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', ch, gm, 'dice_roll', 'Rolled 1d20+3: 10 + 3 = **13**', now() - interval '4 hours 30 minutes'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', ch, gm, 'dice_roll', 'Rolled 5d6>=4: 2, 5, 3, 6, 1 — **2 successes (≥4)**', now() - interval '4 hours');

  insert into public.messages (channel_id, sender_id, type, content, created_at) values
    (ch, gm, 'scene', 'The ancient grove opens before you. Twisted roots guard a yawning shaft descending into darkness.', now() - interval '2 hours'),
    (ch, gm, 'npc', 'None shall pass without paying tribute to the Goblin King!', now() - interval '90 minutes'),
    (ch, p1, 'regular', 'We could try to sneak past the guards. Make a [DC 12 DEX Check](check:DEX:12) to move silently.', now() - interval '80 minutes'),
    (ch, p2, 'regular', 'I''ll check the walls for secret doors first. Anybody have a torch?', now() - interval '70 minutes'),
    (ch, p3, 'regular', 'Rolling perception @Mira GM — I want to listen at the door.', now() - interval '60 minutes');

  insert into public.dice_rolls (message_id, channel_id, roller_id, notation, result, breakdown) values
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', ch, gm, '2d6', 8, '{"rolls":[3,5],"dropped":[],"modifier":0,"mode":"sum"}'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', ch, gm, '1d20+3', 13, '{"rolls":[10],"dropped":[],"modifier":3,"mode":"sum"}'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', ch, gm, '5d6>=4', 2, '{"rolls":[2,5,3,6,1],"dropped":[],"modifier":0,"mode":"successes","target":4,"successes":2}');

  -- A room message, inserted last so the lobby preview shows the room prefix
  -- (#621 Phase 4).
  insert into public.messages (id, channel_id, sender_id, type, content, created_at, sub_channel_id) values
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', ch, p2, 'regular', 'Should we rest before the shaft? I''m low on rations.', now() - interval '50 minutes', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

  insert into public.dice_roll_favorites (user_id, channel_id, notation) values
    (gm, ch, '1d20+3');

  -- #674: a *listed* channel, so the lobby's Discover tab has a card for a game
  -- shot.new has not joined and the GM's Settings button carries the pending-request
  -- badge. Owned by shot.gm (any listed game shows in Discover, including your own).
  -- Idempotent like the rest: recreated by name + code.
  delete from public.channels where name = 'The Ashen Vault' and invite_code = 'E5F6A7B8';

  insert into public.channels (id, name, gm_id, invite_code, game_system, join_mode, description, constraints, application_prompt)
  values (gen_random_uuid(), 'The Ashen Vault', gm, 'E5F6A7B8', 'shadowdark', 'approval',
    'A weekly Shadowdark campaign digging into a vault that should have stayed sealed. We play Wednesday evenings, two scenes a week, and we keep the horror grounded.',
    'Post most weekdays, keep the tone collaborative, and use the safety tools without hesitation. New and first-time players very welcome.',
    'What are you hoping to get out of this campaign?')
  returning id into ch2;

  insert into public.channel_members (channel_id, user_id, character_name, attributes) values
    (ch2, gm, 'Vault GM', '{}'::jsonb);

  -- One application waiting on the GM, so the queue and its badge have content.
  insert into public.channel_join_requests (channel_id, user_id, character_name, message, status) values
    (ch2, p3, 'Pip', 'I love a slow-burn dungeon crawl and I can post most days.', 'pending');

  -- #808: the Discover shot also frames the platform band, which reads the
  -- hourly platform_stats cache. A fresh database (or one reset just before
  -- seeding) would photograph zeros, so recompute it from these fixtures.
  -- Owner-only: this seeds as postgres.
  perform public.refresh_platform_stats();
end $$;
