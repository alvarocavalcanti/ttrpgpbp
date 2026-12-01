// Runtime validation for legacy Supabase reads that trusted the generated DB
// types blind (issue #338, extends the #305 chat pattern). Rows crossing the
// PostgREST/RPC boundary are untrusted `unknown`; these schemas reject
// malformed rows before they reach state, so a schema/RLS-injected row-shape
// change drops the row instead of rendering undefined props.
//
// Schemas validate the identity and display columns the UI consumes and keep
// unknown keys (z.looseObject) so spreads into the generated row types stay
// complete.

import { z } from 'zod'

export function parseRow<T>(schema: z.ZodType<T>, row: unknown): T | null {
  const parsed = schema.safeParse(row)
  if (!parsed.success) {
    // Log shape only — rows can carry private content (admin threads,
    // messages) and must never be dumped whole to the console/log collector.
    console.error(
      'Malformed row dropped by runtime validation:',
      parsed.error.issues,
      'row keys:',
      row && typeof row === 'object' ? Object.keys(row) : typeof row,
    )
    return null
  }
  return parsed.data
}

// Lenient display fragment for joined profiles.
export const ProfileRefSchema = z.looseObject({
  display_name: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
})

export type ProfileRef = z.infer<typeof ProfileRefSchema>

// Joined profiles arrive as object or one-to-many array depending on the
// query; accept both (normalizeProfileRef collapses the array afterwards).
const JoinedProfileRefSchema = z.union([ProfileRefSchema, z.array(ProfileRefSchema)])

// Accepts a joined profile in either object or one-to-many array shape.
export function normalizeProfileRef(value: unknown): ProfileRef | null {
  const ref = Array.isArray(value) ? value[0] : value
  return parseRow(ProfileRefSchema, ref)
}

export const ChannelRowSchema = z.looseObject({
  id: z.string(),
  name: z.string().nullish(),
  gm_id: z.string().nullish(),
  is_archived: z.boolean().nullish(),
  game_system: z.string().nullish(),
  created_at: z.string().nullish(),
  last_message_at: z.string().nullish(),
  last_message_preview: z.string().nullish(),
})

export const ChannelMemberRowSchema = z.looseObject({
  id: z.string(),
  user_id: z.string(),
  channel_id: z.string().nullish(),
  character_name: z.string().nullish(),
  character_avatar_url: z.string().nullish(),
  character_sheet_url: z.string().nullish(),
  is_active_player: z.boolean().nullish(),
  is_blocked: z.boolean().nullish(),
  joined_at: z.string().nullish(),
  last_read_at: z.string().nullish(),
  notify_all_messages: z.boolean().nullish(),
  notify_gm_messages: z.boolean().nullish(),
  notify_turn: z.boolean().nullish(),
})

export const ChannelNotificationPrefsSchema = z.looseObject({
  notify_all_messages: z.boolean().nullish(),
  notify_gm_messages: z.boolean().nullish(),
  notify_turn: z.boolean().nullish(),
})

export const SearchMessageRowSchema = z.looseObject({
  id: z.string(),
  content: z.string(),
  channel_id: z.string().nullish(),
  sender_id: z.string().nullish(),
  type: z.string().nullish(),
  is_deleted: z.boolean().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  sender: JoinedProfileRefSchema.nullish(),
})

export const AdminThreadRowSchema = z.looseObject({
  id: z.string(),
  created_by: z.string().nullish(),
  gm_id: z.string().nullish(),
  subject: z.string().nullish(),
  type: z.string().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  last_message_at: z.string().nullish(),
  creator: JoinedProfileRefSchema.nullish(),
  gm: JoinedProfileRefSchema.nullish(),
  admin_thread_reads: z.array(z.looseObject({ last_read_at: z.string() })).nullish(),
})

export const AdminMessageRowSchema = z.looseObject({
  id: z.string(),
  content: z.string(),
  thread_id: z.string().nullish(),
  sender_id: z.string().nullish(),
  is_deleted: z.boolean().nullish(),
  is_system: z.boolean().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  sender: JoinedProfileRefSchema.nullish(),
})

export const AdminPollRowSchema = z.looseObject({
  thread_id: z.string(),
  description: z.string().nullish(),
  closed_at: z.string().nullish(),
  created_at: z.string().nullish(),
})

export const AdminPollQuestionRowSchema = z.looseObject({
  id: z.string(),
  thread_id: z.string(),
  position: z.number(),
  prompt: z.string(),
  question_type: z.enum(['short_text', 'single_choice', 'multi_choice']),
  is_required: z.boolean(),
  options: z.array(z.string()).nullish(),
})

export const AdminPollResponseRowSchema = z.looseObject({
  id: z.string(),
  thread_id: z.string(),
  user_id: z.string(),
  submitted_at: z.string().nullish(),
  admin_poll_answers: z.array(z.looseObject({
    question_id: z.string(),
    selected_options: z.array(z.number()).nullish(),
    text_answer: z.string().nullish(),
  })).nullish(),
})

export const AdminPollReportSchema = z.looseObject({
  thread_id: z.string(),
  closed_at: z.string().nullish(),
  views: z.number(),
  replies: z.number(),
  questions: z.array(z.looseObject({
    question_id: z.string(),
    position: z.number(),
    prompt: z.string(),
    question_type: z.enum(['short_text', 'single_choice', 'multi_choice']),
    is_required: z.boolean(),
    options: z.array(z.string()).nullish(),
    total_answers: z.number(),
    option_counts: z.array(z.number()).nullish(),
    text_answers: z.array(z.string()).nullish(),
  })),
})

// Rooms (sub-channels) and their per-room unread, #621.
export const SubChannelRowSchema = z.looseObject({
  id: z.string(),
  channel_id: z.string().nullish(),
  name: z.string().nullish(),
  is_archived: z.boolean().nullish(),
  status_text: z.string().nullish(),
  visibility: z.string().nullish(),
  allow_dice: z.boolean().nullish(),
  allow_scenes: z.boolean().nullish(),
  allow_npc: z.boolean().nullish(),
  allow_whispers: z.boolean().nullish(),
  created_by: z.string().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
})

export const RoomUnreadRowSchema = z.looseObject({
  sub_channel_id: z.string().nullable(),
  unread_count: z.number().nullish(),
})

// Campaign notes (#762). Every row is scope-checked before it reaches state:
// an unknown scope is dropped rather than rendered in the wrong tab.
export const NoteScopeSchema = z.enum(['character', 'party', 'gm'])
export type NoteScope = z.infer<typeof NoteScopeSchema>

export const ChannelNoteRowSchema = z.looseObject({
  id: z.string(),
  channel_id: z.string(),
  author_id: z.string().nullable(),
  scope: NoteScopeSchema,
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
})

export const ProfileRowSchema = z.looseObject({
  id: z.string(),
  display_name: z.string().nullish(),
  avatar_url: z.string().nullish(),
  created_at: z.string().nullish(),
  is_suspended: z.boolean().nullish(),
  terms_version: z.string().nullish(),
  terms_accepted_at: z.string().nullish(),
})

// RPC scalars (unread counts, GM/admin flags) are equally untrusted.
export const RpcCountSchema = z.number()
export const RpcBooleanSchema = z.boolean()

// #674 discovery: the safe projection returned by list_public_channels, and its
// detail sibling get_public_channel. `description` / `constraints` /
// `last_message_at` are nullable in practice — the generated RETURNS TABLE types
// cannot express NULL.
export const PublicChannelRowSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  gm_display_name: z.string().nullish(),
  game_system: z.string().nullish(),
  description: z.string().nullish(),
  constraints: z.string().nullish(),
  member_count: z.number().nullish(),
  last_message_at: z.string().nullish(),
})

export type PublicChannel = z.infer<typeof PublicChannelRowSchema>

export const PublicChannelDetailRowSchema = PublicChannelRowSchema.extend({
  application_prompt: z.string().nullish(),
  is_member: z.boolean().nullish(),
  pending_request_id: z.string().nullish(),
})

export type PublicChannelDetail = z.infer<typeof PublicChannelDetailRowSchema>

// The anonymous /directory projection (#674, #856): GM-authored name,
// description, and game system. Member count and activity are deliberately
// absent on every anonymous surface, and the server-side projection is pinned
// by its own pgTAP assertion.
export const AnonPublicChannelRowSchema = z.looseObject({
  name: z.string(),
  description: z.string().nullish(),
  game_system: z.string().nullish(),
})

export type AnonPublicChannel = z.infer<typeof AnonPublicChannelRowSchema>

// The platform totals projection (#808): get_platform_stats() returns six
// scalars, deliberately no per-game or per-person data. The server-side
// projection is pinned by its own pgTAP assertion; both the public directory
// band and the Discover band render only these figures.
export const PlatformStatsRowSchema = z.looseObject({
  games: z.number(),
  messages: z.number(),
  members: z.number(),
  active_games: z.number(),
  recruiting_games: z.number(),
  new_games_week: z.number(),
})

export type PlatformStatsRow = z.infer<typeof PlatformStatsRowSchema>

// The anonymous /game/:id page projection (#755): the GM-authored listing copy
// a signed-out visitor can read before signing in. Smaller than the signed-in
// get_public_channel detail by design — no member count, activity, or
// membership state. The server-side projection is pinned by its own pgTAP
// assertion.
export const AnonPublicChannelDetailRowSchema = z.looseObject({
  name: z.string(),
  game_system: z.string().nullish(),
  description: z.string().nullish(),
  constraints: z.string().nullish(),
  application_prompt: z.string().nullish(),
  gm_display_name: z.string().nullish(),
})

export type AnonPublicChannelDetail = z.infer<typeof AnonPublicChannelDetailRowSchema>

// A join application on a listed channel (#674). Read straight from
// channel_join_requests, which RLS scopes to the applicant and the channel's GM.
export const JoinRequestRowSchema = z.looseObject({
  id: z.string(),
  channel_id: z.string(),
  user_id: z.string(),
  character_name: z.string(),
  message: z.string().nullish(),
  status: z.string(),
  created_at: z.string(),
})

// The applicant's own decided applications still to be acknowledged (#722), from
// get_my_join_request_decisions. The channel name is resolved server-side: the
// applicant is not a member of a channel they were rejected from. `is_member` is
// the caller's access right now, which an approval does not guarantee (they may
// have been removed since).
export const MyJoinRequestDecisionRowSchema = z.looseObject({
  id: z.string(),
  channel_id: z.string(),
  channel_name: z.string(),
  status: z.string(),
  decided_at: z.string(),
  is_member: z.boolean().nullish(),
})

export type JoinRequest = z.infer<typeof JoinRequestRowSchema>
