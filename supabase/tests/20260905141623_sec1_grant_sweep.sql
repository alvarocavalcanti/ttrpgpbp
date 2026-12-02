-- Issue #402 / SEC-1: grant-sweep verification.
--   * anon has EXECUTE on no user-defined function in public (blanket sweep;
--     extension-owned functions such as pgtap itself are excluded) — with three
--     reviewed exceptions: list_public_channels_anon (#674 Phase 1.5), the
--     anonymous /directory projection (name, description, and the game system
--     already public on /game/:id),
--     get_public_channel_anon (#755), the anonymous /game/:id page (listing
--     copy only), and get_platform_stats (#808), the platform totals (six
--     scalars: games, messages, members, active/recruiting/new-this-week). All
--     are allowlisted by name in the sweep below and asserted separately, so a
--     fourth anon grant still fails this file.
--   * server-only helpers are EXECUTE-blocked for authenticated/service_role
--   * no RETURNS trigger function in public is callable by an API role
--     (class-level guard — 2026-09-20 #558 P2-1; catches future trigger
--     helpers that skip the house revoke without manual list upkeep)
--   * client-facing RPCs keep authenticated EXECUTE
--   * the push pipeline's service_role call into get_unread_totals survives
--   * authenticated cannot call get_unread_totals (2026-09-20 #558 P2-3)

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(74);

SELECT is(
  (SELECT count(*)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e')
     -- The reviewed exceptions: the anonymous /directory projection
     -- (#674 Phase 1.5, name, description, and game system), the anonymous
     -- game page (#755, listing copy only), and the platform totals (#808,
     -- six scalars). Each is SECURITY DEFINER and its own pgTAP file pins
     -- the return type. Never add a fourth name here without that review.
     AND p.proname <> 'list_public_channels_anon'
     AND p.proname <> 'get_public_channel_anon'
     AND p.proname <> 'get_platform_stats'
     AND has_function_privilege('anon', p.oid, 'EXECUTE')),
  0::bigint,
  'anon has EXECUTE on no user-defined function in public except the reviewed projections'
);

SELECT is(
  has_function_privilege('anon', 'public.list_public_channels_anon(text,integer,integer)', 'EXECUTE'),
  true,
  'the directory projection is allowlisted for anon'
);

SELECT is(
  has_function_privilege('anon', 'public.get_public_channel_anon(uuid)', 'EXECUTE'),
  true,
  'the game-page projection is allowlisted for anon'
);

SELECT is(
  has_function_privilege('anon', 'public.get_platform_stats()', 'EXECUTE'),
  true,
  'the platform stats projection is allowlisted for anon'
);

SELECT is(
  has_function_privilege('authenticated', 'public.retry_failed_push_invocations(integer)', 'EXECUTE'),
  false,
  'authenticated cannot call retry_failed_push_invocations'
);
SELECT is(
  has_function_privilege('service_role', 'public.retry_failed_push_invocations(integer)', 'EXECUTE'),
  false,
  'service_role cannot call retry_failed_push_invocations'
);
SELECT is(
  has_function_privilege('authenticated', 'public.push_notification_config_value(text)', 'EXECUTE'),
  false,
  'authenticated cannot call push_notification_config_value'
);
SELECT is(
  has_function_privilege('authenticated', 'public.build_dice_content(text,integer[],integer,integer)', 'EXECUTE'),
  false,
  'authenticated cannot call build_dice_content'
);
SELECT is(
  has_function_privilege('authenticated', 'public.roll_dice_unchecked(uuid,text,uuid,text,integer,uuid,uuid)', 'EXECUTE'),
  false,
  'authenticated cannot call roll_dice_unchecked'
);
SELECT is(
  has_function_privilege('authenticated', 'public.is_suspended(uuid)', 'EXECUTE'),
  false,
  'authenticated cannot call is_suspended'
);
SELECT is(
  has_function_privilege('authenticated', 'public.resolve_mention_user_ids(uuid,text)', 'EXECUTE'),
  false,
  'authenticated cannot call resolve_mention_user_ids'
);

-- Issue #429: trigger helpers left EXECUTE-able by the blanket
-- sweep grant (created after it, or missed by its explicit list). Trigger
-- functions cannot be invoked directly. Policy helpers (is_active_gm,
-- is_channel_gm, is_channel_member, is_server_admin), the client RPC
-- get_channel_salt and the computed-column helper has_password are
-- deliberately NOT revoked — policies, the pre-join flow and channel reads
-- call them with the invoking user's privileges.

-- 1. Trigger functions (row guards, wired via CREATE TRIGGER only).
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_gm_transfer_validity()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_gm_transfer_validity'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_gm_transfer_validity()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_gm_transfer_validity'
);
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_image_upload_rules()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_image_upload_rules'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_image_upload_rules()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_image_upload_rules'
);
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_member_field_bounds()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_member_field_bounds'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_member_field_bounds()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_member_field_bounds'
);
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_member_insert_consent()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_member_insert_consent'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_member_insert_consent()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_member_insert_consent'
);
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_url_scheme()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_url_scheme'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_url_scheme()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_url_scheme'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_member_identity_change()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_member_identity_change'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_member_identity_change()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_member_identity_change'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_member_self_block_toggle()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_member_self_block_toggle'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_member_self_block_toggle()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_member_self_block_toggle'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_message_routing_change()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_message_routing_change'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_message_routing_change()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_message_routing_change'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_message_update_tampering()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_message_update_tampering'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_message_update_tampering()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_message_update_tampering'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_non_gm_active_player_change()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_non_gm_active_player_change'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_non_gm_active_player_change()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_non_gm_active_player_change'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_self_suspension_change()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_self_suspension_change'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_self_suspension_change()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_self_suspension_change'
);
SELECT is(
  has_function_privilege('authenticated', 'public.prevent_server_admin_escalation()', 'EXECUTE'),
  false,
  'authenticated cannot call prevent_server_admin_escalation'
);
SELECT is(
  has_function_privilege('service_role', 'public.prevent_server_admin_escalation()', 'EXECUTE'),
  false,
  'service_role cannot call prevent_server_admin_escalation'
);
SELECT is(
  has_function_privilege('authenticated', 'public.set_channel_last_message_at()', 'EXECUTE'),
  false,
  'authenticated cannot call set_channel_last_message_at'
);
SELECT is(
  has_function_privilege('service_role', 'public.set_channel_last_message_at()', 'EXECUTE'),
  false,
  'service_role cannot call set_channel_last_message_at'
);
SELECT is(
  has_function_privilege('authenticated', 'public.validate_message_mentions()', 'EXECUTE'),
  false,
  'authenticated cannot call validate_message_mentions'
);
SELECT is(
  has_function_privilege('service_role', 'public.validate_message_mentions()', 'EXECUTE'),
  false,
  'service_role cannot call validate_message_mentions'
);

-- 2026-09-20 #558 P2-1: post-sweep trigger helpers that shipped without the
-- house revoke (fixed by 20260920182740_audit_20260920_grant_hardening).
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_abuse_report_integrity()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_abuse_report_integrity'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_abuse_report_integrity()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_abuse_report_integrity'
);
SELECT is(
  has_function_privilege('authenticated', 'public.enforce_abuse_report_immutable_report_target()', 'EXECUTE'),
  false,
  'authenticated cannot call enforce_abuse_report_immutable_report_target'
);
SELECT is(
  has_function_privilege('service_role', 'public.enforce_abuse_report_immutable_report_target()', 'EXECUTE'),
  false,
  'service_role cannot call enforce_abuse_report_immutable_report_target'
);
SELECT is(
  has_function_privilege('authenticated', 'public.handle_email_opt_in_change()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_email_opt_in_change'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_email_opt_in_change()', 'EXECUTE'),
  false,
  'service_role cannot call handle_email_opt_in_change'
);

-- Class-level guard: no RETURNS trigger function in public may be directly
-- callable by an API role. Trigger functions cannot be invoked directly
-- (they raise "record NEW is not assigned yet"), so nothing legitimate needs
-- these grants; a future helper that merges without a revoke fails loudly.
SELECT is(
  (SELECT count(*)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.prorettype = 'pg_catalog.trigger'::regtype
     AND p.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0::bigint,
  'authenticated has EXECUTE on no trigger function in public'
);
SELECT is(
  (SELECT count(*)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.prorettype = 'pg_catalog.trigger'::regtype
     AND p.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e')
     AND has_function_privilege('service_role', p.oid, 'EXECUTE')),
  0::bigint,
  'service_role has EXECUTE on no trigger function in public'
);

-- 2. Auth hook / notification trigger functions.
SELECT is(
  has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_new_user'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_new_user()', 'EXECUTE'),
  false,
  'service_role cannot call handle_new_user'
);
SELECT is(
  has_function_privilege('authenticated', 'public.handle_new_user_prefs()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_new_user_prefs'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_new_user_prefs()', 'EXECUTE'),
  false,
  'service_role cannot call handle_new_user_prefs'
);
SELECT is(
  has_function_privilege('authenticated', 'public.handle_active_player_notification()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_active_player_notification'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_active_player_notification()', 'EXECUTE'),
  false,
  'service_role cannot call handle_active_player_notification'
);
SELECT is(
  has_function_privilege('authenticated', 'public.handle_admin_message_inserted()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_admin_message_inserted'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_admin_message_inserted()', 'EXECUTE'),
  false,
  'service_role cannot call handle_admin_message_inserted'
);
SELECT is(
  has_function_privilege('authenticated', 'public.handle_new_message_notification()', 'EXECUTE'),
  false,
  'authenticated cannot call handle_new_message_notification'
);
SELECT is(
  has_function_privilege('service_role', 'public.handle_new_message_notification()', 'EXECUTE'),
  false,
  'service_role cannot call handle_new_message_notification'
);

-- 3. has_password(channels) KEEPS authenticated EXECUTE: it backs the
-- has_password computed column, which PostgREST invokes during reads —
-- including plain `select=*` queries (verified live: revoking fails every
-- channels read that expands the computed column). Row visibility is RLS's
-- job; the helper stays callable.

-- Policy helpers must KEEP authenticated EXECUTE: RLS policy expressions run
-- with the invoking user's privileges, so revoking them breaks every policy.
SELECT is(
  has_function_privilege('authenticated', 'public.is_active_gm(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps is_active_gm (referenced in RLS policies)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.is_channel_gm(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps is_channel_gm (referenced in RLS policies)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.is_channel_member(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps is_channel_member (referenced in RLS policies)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.is_server_admin()', 'EXECUTE'),
  true,
  'authenticated keeps is_server_admin (referenced in RLS policies)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.get_channel_salt(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps get_channel_salt (client RPC, pre-join flow)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.has_password(channels)', 'EXECUTE'),
  true,
  'authenticated keeps has_password (computed column, invoked by channel reads)'
);

SELECT is(
  has_function_privilege('authenticated', 'public.send_message(uuid,text,text,uuid,uuid,uuid[],text,text,uuid,uuid,boolean)', 'EXECUTE'),
  true,
  'authenticated keeps send_message (client RPC)'
);
SELECT is(
  has_function_privilege('service_role', 'public.get_unread_totals(uuid[])', 'EXECUTE'),
  true,
  'service_role keeps get_unread_totals (push pipeline uses it)'
);
-- 2026-09-20 #558 P2-3: batch totals take arbitrary user ids and are
-- invoker-rights — service-role-only, matching get_admin_unread_totals.
SELECT is(
  has_function_privilege('authenticated', 'public.get_unread_totals(uuid[])', 'EXECUTE'),
  false,
  'authenticated cannot call get_unread_totals'
);
SELECT is(
  has_function_privilege('authenticated', 'public.mark_channel_read(uuid,boolean)', 'EXECUTE'),
  true,
  'authenticated keeps mark_channel_read (read-state RPC; anon grant stripped by 20260907132031)'
);

-- #621 rooms: the client-facing room RPCs keep authenticated EXECUTE; the
-- anon=0 sweep above covers their anon revoke.
SELECT is(
  has_function_privilege('authenticated', 'public.create_sub_channel(uuid,text,boolean,boolean,boolean,boolean,text,uuid[])', 'EXECUTE'),
  true,
  'authenticated keeps create_sub_channel (client RPC; #722 feature flags, #774 audience)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.update_sub_channel(uuid,text,boolean,boolean,boolean,boolean,boolean)', 'EXECUTE'),
  true,
  'authenticated keeps update_sub_channel (client RPC)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.delete_sub_channel(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps delete_sub_channel (client RPC)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.mark_sub_channel_read(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps mark_sub_channel_read (client RPC)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.get_channel_room_unread(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps get_channel_room_unread (client RPC)'
);
SELECT is(
  has_function_privilege('authenticated', 'public.get_user_channel_previews(uuid)', 'EXECUTE'),
  true,
  'authenticated keeps get_user_channel_previews (lobby preview RPC)'
);
SELECT is(
  has_function_privilege('anon', 'public.get_user_channel_previews(uuid)', 'EXECUTE'),
  false,
  'anon cannot read per-viewer previews'
);

SELECT * FROM finish();
ROLLBACK;
