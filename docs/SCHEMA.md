# Database Schema & Security

## Schema Overview

### `profiles`

Extends Supabase `auth.users`. Created automatically on first sign-in.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | FK to `auth.users.id` |
| `display_name` | text | From Google account; maximum 40 characters |
| `email` | text | From Google account |
| `avatar_url` | text, nullable | From Google account or custom; maximum 500 characters |
| `created_at` | timestamptz | Default `now()` |
| `age_verified_at` | timestamptz, nullable | 16+ self-attestation timestamp, stamped once by `confirm_age()`; browser roles cannot write it (trigger guard) |
| `terms_accepted_at` | timestamptz, nullable | Terms acceptance timestamp, re-stamped by `confirm_terms(version)` on every explicit accept (re-consent gate only — never silently); browser roles cannot write it (trigger guard) |
| `terms_version` | text, nullable | Accepted terms version; the client gates on it for re-consent |

### `channels`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `name` | text | Maximum 80 characters |
| `avatar_url` | text, nullable | Public URL of the uploaded channel avatar (maximum 500 characters; path `{channel_id}/avatar/*.jpg` in the `images` storage bucket) |
| `gm_id` | UUID, FK → profiles, nullable | Creator, channel owner. Nullable + `ON DELETE SET NULL`: deleting a GM's account **orphans** the channel (chat history survives). Server admins reclaim orphans via `admin_claim_channel`. |
| `is_archived` | boolean | Default `false`. True = hidden from main lobby, read-only/hidden |
| `invite_code` | text, unique | For invite link sharing |
| `map_url` | text, nullable | External link; maximum 500 characters |
| `resources_url` | text, nullable | External link; maximum 500 characters |
| `status_text` | text, nullable | Free-form markdown (initiative, timers, etc.) for **Main** (the room-less timeline); maximum 2,000 characters. A named room's status lives on `sub_channels.status_text` (#752) |
| `last_message_at` | timestamptz, nullable | Set on message insert via trigger; used for lobby ordering |
| `join_mode` | `channel_join_mode`, default `invite` | `invite` = today's private/invite-only channel; `approval` = **listed** (apply-only, discoverable) |
| `description` | text, nullable | Listing copy, required non-blank when `join_mode = 'approval'`; maximum 600 characters |
| `constraints` | text, nullable | What the GM expects from players; required non-blank when `join_mode = 'approval'`; maximum 600 characters |
| `application_prompt` | text, nullable | Optional question shown on the apply form; maximum 300 characters |
| `listing_takedown_at` | timestamptz, nullable | Set by `admin_takedown_channel`, cleared by `admin_restore_channel_listing`; while set the GM cannot re-list. Distinguishes an admin takedown from an ordinary private channel |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

### `channel_join_requests`

Applications to a **listed** channel (`join_mode = 'approval'`). Written only
through the SECURITY DEFINER RPCs — `request_to_join_channel`,
`withdraw_join_request`, `decide_join_request` — so a client can never set
`status = 'approved'` directly. Applicants read their own rows; the channel's GM
reads theirs.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `channel_id` | UUID, FK → channels | `ON DELETE CASCADE` |
| `user_id` | UUID, FK → profiles | `ON DELETE CASCADE` |
| `character_name` | text | Name the applicant supplied; becomes their member name on approval |
| `message` | text, nullable | Their answer to the GM's prompt; maximum 1,000 characters |
| `status` | `join_request_status`, default `pending` | `pending` / `approved` / `rejected` / `withdrawn` |
| `created_at` | timestamptz | |
| `decided_at` | timestamptz, nullable | |
| `decided_by` | UUID, FK → profiles, nullable | `ON DELETE SET NULL` |

One open application per user per channel (partial unique index on
`(channel_id, user_id) WHERE status = 'pending'`).

### `channel_secrets`

GM-only (RLS) table holding channel access-password material and the GM-only
resources URL. The hash is derived client-side (PBKDF2-SHA256, 210k
iterations); `get_channel_salt(channel_id)` exposes the salt to joining users
so they can re-derive the expected hash. `get_join_channel_preview(channel_id)`
returns a safe projection (name, game_system, has_password) for the join form.

| Column | Type | Notes |
|---|---|---|
| `channel_id` | UUID, PK, FK → channels | |
| `password_hash` | text, nullable | Null = no password required |
| `password_salt` | text, nullable | PBKDF2 salt (hex). Null on legacy pre-salt channels |
| `gm_only_resources_url` | text, nullable | GM-only link, maximum 500 characters, never visible to members |

### `channel_members`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `channel_id` | UUID, FK → channels | |
| `user_id` | UUID, FK → profiles | |
| `character_name` | text | |
| `character_avatar_url` | text, nullable | Per-channel character portrait. A bare object path into the `images` bucket (`{channel_id}/character/{uuid}.jpg`) or an http(s) URL; max 500 characters. A member may set or clear their own row; the channel's GM may clear another member's row. Replaces the account picture in that channel only |
| `character_notes` | text, nullable | Plain-text notes (no markdown), maximum 500 characters, shown in the member list |
| `character_sheet_url` | text, nullable | Maximum 500 characters |
| `away_message` | text, nullable | Maximum 200 characters |
| `is_active_player` | boolean | Default `false`. Multiple can be active. |
| `is_blocked` | boolean | Default `false`. Blocked members lose channel access (`is_channel_member()` excludes them) and can be unblocked by the GM. (Kick deletes the row) |
| `joined_at` | timestamptz | Also the read baseline for a room with no `sub_channel_reads` row: a player who joins a game with existing room history starts caught up instead of seeing every old room message as unread |
| `last_read_at` | timestamptz | Advanced by `mark_channel_read` on every channel visit; drives the "New messages" divider and the members' last-seen view |
| `main_last_read_at` | timestamptz, nullable | Main's own read mark (#621 follow-up), advanced only when `mark_channel_read(..., p_mark_main => true)` is called from Main (the default is `true`, which keeps a cached bundle that passes only the channel id working). Backfilled from `last_read_at`, and every insert defaults it to the row's own `last_read_at`, so a room visit never clears Main |

**Constraints:** Unique constraint on (`channel_id`, `user_id`)

`channels.last_message_preview` is a channel-wide projection (sender + room
prefix, plus the latest message time) kept for channel-wide readers; the Lobby
does **not** use it — `get_user_channel_previews` returns the per-viewer last
message instead (WhatsApp/Telegram rule), which the shared column cannot express
because it is NULLed for whispers and restricted rooms to protect other members.

### `messages`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `channel_id` | UUID, FK → channels | |
| `sender_id` | UUID, FK → profiles | `ON DELETE SET NULL` — when a user deletes their account, their messages stay but the author is anonymized |
| `type` | text | `regular`, `scene`, `dice_roll`, `system` |
| `content` | text | Markdown content; messages and edits maximum 4,000 characters |
| `whisper_to` | UUID, FK → profiles, nullable | If set: visible only to sender + this user + GM |
| `reply_to` | UUID, FK → messages, nullable | The message this one replies to (must be in the same channel) |
| `npc_name` / `npc_avatar_url` | text, nullable | Snapshot of the NPC identity for `npc` messages; maximum 40 / 500 characters |
| `roll_dc` / `roll_success` | integer / boolean, nullable | Called-out DC check target + outcome (meets beats) |
| `mention_user_ids` | uuid[], nullable | Canonical mention recipients, resolved + validated server-side |
| `client_request_id` | UUID, nullable | Idempotency key (sender + channel unique): a command replay returns the existing row instead of duplicating |
| `sub_channel_id` | UUID, FK → sub_channels, nullable | Room the message belongs to (`NULL` = Main). `ON DELETE RESTRICT`: a room with messages cannot be deleted. Immutable once written (routing trigger). |
| `is_edited` | boolean | Default `false` |
| `is_deleted` | boolean | Default `false`. Soft delete — content replaced in UI. |
| `search_vector` | tsvector | Generated column for full-text search |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

### `sub_channels` (Rooms, #621)

Rooms are a message-scoping dimension on top of a channel, not child `channels`
rows. Membership, character identity, and the channel cap all stay keyed on the
parent `channel_id`; only the message room is new.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `channel_id` | UUID, FK → channels | `ON DELETE CASCADE` |
| `name` | text | 1–40 characters after trim; unique per channel case-insensitively |
| `is_archived` | boolean | Default `false`. Archived rooms leave the tab bar but stay readable. |
| `visibility` | text | `all` (every member), `gm` (only the GM), or `private` (the GM + invited players). Default `all`. |
| `status_text` | text, nullable | Free-form markdown status for this room (initiative, timers, etc.); maximum 2,000 characters. Main has no row here and uses `channels.status_text` (#752) |
| `allow_dice` / `allow_scenes` / `allow_npc` / `allow_whispers` | boolean | Default `true`. Per-room capability flags (#621 Phase 2); Main is unrestricted. |
| `created_by` | UUID, FK → profiles, nullable | `ON DELETE SET NULL` |
| `created_at` / `updated_at` | timestamptz | |

All writes go through GM-only RPCs; the table has a SELECT-only policy. A room
with messages is retired by archiving, never hard-deleted. Capability flags are
enforced by the `messages_room_capabilities` BEFORE INSERT trigger, so they apply
to the command RPCs and to direct inserts alike.

### `sub_channel_members`

Invited players of a `private` room (#621 Phase 3). The GM and channel membership
always grant access; this table only widens a private room to named members.

| Column | Type | Notes |
|---|---|---|
| `sub_channel_id` | UUID, FK → sub_channels | `ON DELETE CASCADE`; part of the composite PK |
| `user_id` | UUID, FK → profiles | `ON DELETE CASCADE`; part of the composite PK |
| `added_by` | UUID, FK → profiles, nullable | `ON DELETE SET NULL` |
| `created_at` | timestamptz | |

Readable by the room's GM and by the member themselves; no client write policy —
`set_sub_channel_audience` is the only writer.

### `sub_channel_reads`

Per-user, per-room read mark backing the unread dot. Own-row RLS.

| Column | Type | Notes |
|---|---|---|
| `sub_channel_id` | UUID, FK → sub_channels | `ON DELETE CASCADE`; part of the composite PK |
| `user_id` | UUID, FK → profiles | `ON DELETE CASCADE`; part of the composite PK |
| `last_read_at` | timestamptz | Default `now()`, advanced by `mark_sub_channel_read` |

### `channel_notes` (Campaign Notes, #762)

Channel-wide notes shared by every room. Three scopes decide who can read a row:
`character` (author + channel GM), `party` (every member + GM, and the note's
author after they leave), and `gm` (GM only). Authors edit and delete their own
entries; the channel and scope are immutable after insert.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `channel_id` | UUID, FK → channels | `ON DELETE CASCADE` |
| `author_id` | UUID, FK → profiles, nullable | `ON DELETE SET NULL` — account deletion anonymises the note instead of destroying a shared notebook |
| `scope` | text | `character`, `party`, or `gm`; immutable after insert |
| `body` | text | Plain text, at least one non-whitespace character, maximum 4,000 characters |
| `created_at` / `updated_at` | timestamptz | `updated_at` maintained by the before-update trigger |

Writes are rejected while the channel is archived; reads stay available.

### `dice_rolls`

Linked to a `dice_roll`-type message. Stores structured data for roll history queries.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `message_id` | UUID, FK → messages | |
| `channel_id` | UUID, FK → channels | Denormalized for easier history queries |
| `roller_id` | UUID, FK → profiles | Who clicked / rolled |
| `notation` | text | e.g., `2d20kh1`, `d6+3` |
| `result` | integer | Final computed result |
| `breakdown` | jsonb | e.g., `{"rolls": [18, 7], "kept": [18], "modifier": 4}` |
| `created_at` | timestamptz | |

### `notification_preferences`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID, PK | |
| `user_id` | UUID, FK → profiles, unique | One row per user |
| `push_enabled` | boolean | Default `true` |
| `badge_enabled` | boolean | Default `true` |
| `email_enabled` | boolean | Default `false` |

---

### `platform_stats` (cached platform totals, #808)

One row (`id` fixed at 1), refreshed hourly by `pg_cron` (`refresh-platform-stats`, minute 7). It exists so anonymous `/directory` traffic never runs `COUNT(DISTINCT …)` over `messages`.

| Column | Type | Notes |
|---|---|---|
| `id` | small integer, PK | `1`; CHECK keeps the table to a single row |
| `games` | bigint | Non-archived `channels` rows, private or listed |
| `messages` | bigint | Non-system messages with a sender, all time; soft-deleted included |
| `members` | bigint | Distinct accounts with at least one `channel_members` row |
| `active_games` | bigint | Non-archived games with ≥2 distinct human senders **and** ≥15 non-system human messages, both within 14 days |
| `recruiting_games` | bigint | Non-archived channels with `join_mode = 'approval'` |
| `new_games_week` | bigint | Non-archived channels created in the last 7 days |
| `computed_at` | timestamptz | Last refresh |

Writers: `refresh_platform_stats()` (SECURITY DEFINER, owner-only — revoked from every API role). Readers: `get_platform_stats()` only (SECURITY DEFINER, STABLE, `EXECUTE` for `anon`, `authenticated`, `service_role`; returns the six figures, coalesced to `0` when the cache row is missing). RLS is enabled with **no policies**, and `anon` holds no grant, so the table itself is unreachable through the Data API.

---

## Row-Level Security (RLS) Policies

Automatic RLS is enabled for all tables, defaulting to deny-all. The following policies control access:

- **profiles**: Any authenticated user can read. Users can only update their own row.
- **channels**: Readable only by their members (`channel_members`) since #81. Non-members read only through safe projections, never the table: `get_join_channel_preview` (name, game system, whether a password is set) for the join form; `list_public_channels` / `get_public_channel` for **listed** channels (id, name, GM display name, game system, description, constraints, member count, last activity, plus the caller's own pending-request state); and `list_public_channels_anon` for signed-out visitors (name, description, and game system — the same system the shareable game page already shows — with a free-text search over those three; no id, GM, member count, or activity). The anonymous surface also exposes **platform-wide totals** through `get_platform_stats()` — games, messages, members, and the active / recruiting / new-this-week figures (see `platform_stats` above). That is the deliberate widening from #808: totals only, never a per-game or per-person figure. `invite_code`, `channel_secrets`, message content, member identities, and `last_message_preview` are never exposed to non-members.
- **channel_members**: Readable by members of the same channel. GM can insert, update, and delete. Users can update their own row (character name, avatar, sheet URL).
- **messages**: Readable by channel members, **with a filter**: if `whisper_to` is set, the row is only visible to `sender_id`, `whisper_to`, and the channel's `gm_id`. A message in a restricted room is visible only to those who can view that room (`can_view_sub_channel`). Senders can update their own messages (enforcing the 15-min window). Senders can soft-delete their own messages. **Direct inserts are restricted**: the client no longer writes `messages` directly — every message goes through a SECURITY DEFINER command (`send_message` / `roll_dice` / `moderate_member` / `join_channel`). The INSERT policy is a defense-in-depth backstop: it rejects archived channels, non-member senders, non-GM scene/NPC types, NPC snapshot fields (`npc_name` / `npc_avatar_url`) from non-GMs, cross-channel reply targets, and non-member whisper targets.
- **dice_rolls**: Readable by channel members. **Insert is revoked from clients** — rolls are only created by the `roll_dice` command, so a fabricated result can never be persisted. Realtime INSERT events are published (`ALTER PUBLICATION`), and the roll history RPC excludes rolls from soft-deleted messages.
- **sub_channels**: Readable only where `can_view_sub_channel(id)` holds — a channel member, and (for a restricted room) the GM or an invited player. **No client write policy** — create/rename/archive/delete/audience are GM-only SECURITY DEFINER RPCs.
- **sub_channel_members**: Readable by the room's GM and by the member themselves. **No client write policy** — `set_sub_channel_audience` is the only writer.
- **sub_channel_reads**: Own-row only (read, insert, update a user's own read mark).
- **channel_notes**: Character notes are readable by their author (even after leaving the channel) and the channel GM; party notes by every channel member, the GM, or the note's author. GM notes only by the GM. Authors insert, update, and delete their own rows, with the channel/scope immutable via a before-update trigger. Archived channels reject writes.
- **notification_preferences**: Users can only read/write their own row.
- **storage.objects (`images` bucket)**: Private bucket. Reads are gated to channel members (`is_channel_member(storage.foldername(name)[1]::uuid)`); a room upload (`{channel_id}/rooms/{room_id}/…`) is gated by `can_view_sub_channel(room_id)` instead, so it follows that room's audience. The server admin is admitted for report investigation. **Writes have no client policy by design** — only the service role (`upload-image`, which enforces the admin toggle, the size cap, the path shape, that a room path names a room of that channel, and GM-of-channel — except for the `character` folder, where any active member of that channel may upload their own character portrait) may INSERT/UPDATE. Adding an INSERT/UPDATE policy on this bucket re-opens a bypass of those server-side gates. `images_delete` remains GM-gated. Object paths are `{channel_id}/{avatar|message|map|resources|npc|character}/{uuid}.jpg`, or `{channel_id}/rooms/{room_id}/{message|npc}/{uuid}.jpg`. Uploads are stored unscanned; abusive uploads are handled through player reports.

### `app_settings`

| Key | Type | Default | Notes |
|---|---|---|---|
| `max_channels_per_user` | number | 10 | Channel cap for non-admin users |
| `image_uploading_enabled` | boolean | `false` | Master toggle for image uploads; off keeps the server near zero cost |
| `image_max_size_mb` | number | 5 | Max upload size before client-side resize |
| `image_retention_days` | number | 0 | `0` keeps images forever; otherwise the `cleanup-images` edge function deletes images older than this many days |

### Admin / data-lifecycle functions

- **System thread** (`admin_threads` type `system`, at most one row via a partial unique index): the server admin's safety-alert inbox in `/messages`. Rows carry a `subject` (`'System'`) and no participant/audience; visibility, reads, and the unread counter are admin-only. `admin_messages.is_system` marks database-authored alerts (`sender_id` NULL, enforced by a CHECK that also keeps browser clients from forging such rows or sending ordinary messages without a sender); the admin can reply in the thread with ordinary messages to record a filed report. User-controlled labels are neutralized with `escape_markdown()` (SQL) before interpolation so names and reasons cannot inject live links. Producer: the `on_abuse_report_alert` trigger (SECURITY DEFINER, best-effort: a delivery failure warns instead of rolling back the report).

- **`admin_read_message(message_id)`** (SECURITY DEFINER, server admin only): returns one message with its sender and channel for report investigation, or no rows if the message no longer exists. Writes a `read_message` row to `audit_logs` on every call.
- **Polls** (`admin_threads` type `poll`): the server admin's multi-question feedback thread in `/messages`, addressed to `gms` or `all_users` and reusing the announcement audience visibility, read markers, unread badge and push pipeline. `admin_polls` holds the optional description and `closed_at`; `admin_poll_questions` holds 1+ ordered questions (`short_text`, `single_choice`, `multi_choice`) with 2–5 option labels; `admin_poll_responses` enforces `UNIQUE (thread_id, user_id)` so each user submits once; `admin_poll_answers` stores one row per answered question (`selected_options` zero-based indexes, or a 500-character `text_answer`). All four tables are RLS-protected and granted only to `authenticated` and `service_role`; responses and answers are readable only by their own respondent (no admin bypass), so per-user attribution never reaches a browser session. There is no client write policy — `create_admin_poll`, `submit_admin_poll_response` and `close_admin_poll` (SECURITY DEFINER) are the only writers, and `get_admin_poll_report` is the server admin's only read path, returning views, replies and anonymous per-question aggregates. Deleting the poll thread cascades through all four tables, so its responses do not outlive the thread.
- **`admin_list_user_messages(user_id, before, before_id, limit)`** (SECURITY DEFINER, server admin only): paged message history for a user, newest first, including soft-deleted rows (served by `messages_sender_created_idx`). Records a `list_user_messages` audit row. The cursor is `(created_at, id)` — `before_id` breaks ties between rows sharing a timestamp — and the admin modal pages with a "Load older messages" control.
- **`upload-image` edge function**: the only writer of stored objects. Verifies the caller's JWT, checks the path shape and that the caller may write it — the channel's GM for every folder, or any active member of that channel for the `character` folder (per-channel portraits); a room path must also name a room of that same channel — enforces the admin toggle (`image_uploading_enabled`) and the size cap (`image_max_size_mb`), then stores the object with the service role. Uploads are stored unscanned.
- **Admin image access**: there is no admin RPC for images. The `images_select` storage policy admits the server admin, so a reported image can be inspected through the Storage API or the dashboard.
- **`admin_claim_channel(channel_id)`** (SECURITY DEFINER, server admin only): sets `channels.gm_id` to the caller for an orphaned (`gm_id IS NULL`) channel — no-op otherwise. Lets admins reclaim channels left behind by deleted GMs.
- **`delete-account` edge function**: verifies the caller's JWT, rejects the sole server admin (would leave the app headless), then calls `auth.admin.deleteUser`. Cascades erase the user's profiles, memberships, dice rolls, reactions, preferences, and push subscriptions; their sent messages are anonymized (`sender_id SET NULL`) and whispers addressed to them are deleted (`whisper_to CASCADE`).
- **`cleanup-images` edge function**: scheduled daily by the
  `.github/workflows/cleanup-images.yml` GitHub Actions cron, which carries
  `CLEANUP_IMAGES_SECRET`; deletes `images` bucket objects older than
  `app_settings.image_retention_days` (no-op while 0). It walks the bucket tree
  recursively, so objects under `{channel_id}/{folder}/` and
  `{channel_id}/rooms/{room_id}/{folder}/` are found. Each deletion batch is
  recorded in `image_cleanup_audit`.

### `image_cleanup_audit`

Internal service-role audit table. Browser clients have no access.

| Column | Type | Notes |
|---|---|---|
| `id` | bigint, identity | Batch audit ID |
| `run_id` | UUID | Groups batches from one cleanup run |
| `retention_days` | integer | Retention configuration used |
| `cutoff_at` | timestamptz | Deletion cutoff |
| `object_paths` | text[] | Objects in batch, maximum 500 |
| `status` | text | `pending`, `deleted`, or `failed` |
| `error_message` | text, nullable | Failure detail when status is `failed` |
| `created_at` / `completed_at` | timestamptz | Batch lifecycle timestamps |

### Command RPCs (backend-authoritative mutations)

All commands are SECURITY DEFINER with `search_path = public`, derive the caller from `auth.uid()`, validate channel membership and permissions, enforce content/field limits, and commit their writes in a single transaction. They return the canonical persisted rows.

| Function | Purpose | Enforces |
|---|---|---|
| `send_message` | Create a `regular`/`scene`/`npc` message in Main or a room (+ optional active-player flip) | membership, archived, type authz (scene/NPC GM-only), content length, room belongs to channel, reply target same room, whisper target is member, mention resolution + `@all` GM-only, NPC roster snapshot, idempotency |
| `roll_dice` | Roll dice and persist the message + `dice_rolls` row atomically | notation regex, dice/sides limits, warning maximum 500 characters, modifier 1–4 digits (±9999) and not game-system bounded, DC success (meets beats), archived, membership, room belongs to channel, reply target same room, idempotency |
| `moderate_member` | Block / unblock / kick / leave + system message | GM-only (block/unblock/kick), self-only (leave), GM is never removable |
| `update_channel_settings` | Save `channels` + `channel_secrets` + `channel_safety_tools` in one transaction | GM-only, field length limits |
| `update_channel_status` | Update a room's status (`channels.status_text` for Main, `sub_channels.status_text` for a named room) + system message in that room | GM-only, suspended blocked, room must belong to the channel, no-op (unchanged text) skipped, archived allowed (matches settings) |
| `join_channel` | Join + attributes + join system message | password/invite, archived, channel cap, attribute bounds |
| `create_sub_channel` | Create a room with its audience and invited players in one transaction (#774) | GM-only, suspended, archived channel, trimmed name 1–40 chars, unique per channel, not `Main` (reserved), hardcoded cap of 10 active rooms (server admins bypass), `visibility` ∈ `all`/`gm`/`private`, invitees must be unblocked channel members (ignored unless `private`) |
| `update_sub_channel` | Rename, archive/restore, and set per-room capability flags (`allow_dice` / `allow_scenes` / `allow_npc` / `allow_whispers`) | GM-only, same name validation (reserved `Main` included); restoring at the active cap is rejected |
| `delete_sub_channel` | Hard-delete an empty room | GM-only, refused when the room has any messages (archive instead) |
| `mark_sub_channel_read` | Advance the caller's per-room read mark | membership |
| `get_channel_room_unread` | Read-only per-room unread counts, including the Main (`NULL`) group | member-only, mirrors `get_user_channels_unread` (excludes own, deleted, and unreadable whispers); Main reads `main_last_read_at`, a room without a read row falls back to `joined_at` |
| `get_user_channel_previews` | Read-only, per-viewer Lobby preview: the last message **this caller** can see per channel (content, sender label, room-name prefix) | self-only (`p_user_id` must match `auth.uid()`), skips deleted messages and every whisper/room the caller cannot read |
| `set_sub_channel_audience` | Set a room's `visibility` and replace its invited players (#621 Phase 3) | GM-only, `visibility` ∈ `all`/`gm`/`private`, invited users must be channel members |
| `get_channel_roll_history` | Read-only roll history (excluding rolls from soft-deleted messages), attributed to each roller's channel character name (account name as fallback) | member-only via RLS |
| `create_admin_poll(subject, audience, description, questions)` | Publish a poll: thread + poll row + ordered questions + intro message + author read marker in one transaction | server admin, trimmed subject 1–100, description ≤ 2,000, 1+ questions with prompt 1–300, choice questions with 2–5 labels (1–150 each) |
| `submit_admin_poll_response(thread_id, answers)` | Record the caller's single final submission | audience eligibility (server admins may always answer; suspended or non-target users excluded), poll open, one submission per user, required questions answered, at least one answer overall, choice indexes in range, single choice ≤ 1, text ≤ 500 (trimmed) |
| `close_admin_poll(thread_id)` | Stamp `closed_at`/`closed_by` | server admin only; idempotent (`COALESCE`) |
| `get_admin_poll_report(thread_id)` | Aggregated report: distinct views, replies, per-question option counts and anonymous text answers | server admin only, never returns a responder next to an answer |

---

## Full-Text Search Setup

A generated `tsvector` column on `messages` enables fast, free full-text search via PostgreSQL:

```sql
ALTER TABLE messages
  ADD COLUMN search_vector tsvector
  GENERATED ALWAYS AS (to_tsvector('english', content)) STORED;

CREATE INDEX messages_search_idx ON messages USING GIN (search_vector);
```

---

## Design Notes

1. **Soft deletes on messages**: The `is_deleted` flag means the row stays for referential integrity (dice rolls linked to it), but the UI shows "This message was deleted."
2. **`dice_roll` message type**: Rolling happens through the `roll_dice` command, which writes the `messages` row (type `dice_roll`, content = formatted breakdown) and the `dice_rolls` row (structured data) in one transaction. The message appears in the timeline; the `dice_rolls` table powers the roll history view.
3. **`system` message type**: For events like "Player joined the channel", "GM updated the scene", or "GM updated the channel status." Generated by the backend commands (`join_channel`, `moderate_member`, `update_channel_status`), never by clients.
4. **15-minute edit window**: Enforced via a Supabase database function or RLS policy that checks `now() - created_at < interval '15 minutes'`.
5. **The GM is a channel_member**: The GM gets a row in `channel_members` like everyone else. The `gm_id` on the channel identifies them for permission checks.
6. **Migrations**: Schema changes live as timestamped SQL files in `supabase/migrations/`. PR CI validates all migrations apply cleanly from scratch (`supabase db reset`); merging to main pushes them to the remote project. Migration files are immutable once merged — fix issues with a new migration, never an edit.
