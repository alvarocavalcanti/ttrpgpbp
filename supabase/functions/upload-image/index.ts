import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.111.0"
import {
  buildCorsHeaders,
  buildImageMetadata,
  evaluateUploadGuards,
  isJpegSignature,
  isMemberPortraitPath,
  isValidProfileUploadPath,
  isValidUploadPath,
  roomIdFromUploadPath,
} from "./logic.ts"

// Origin allowlist for CORS. Reads the ALLOWED_ORIGINS secret (comma separated)
// if set; otherwise falls back to the shared defaults in logic.ts.
function corsHeaders(req: Request): Record<string, string> {
  const env = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map(o => o.trim())
    .filter(Boolean)
  return buildCorsHeaders(req.headers.get("origin"), env.length > 0 ? env : undefined)
}

function json(body: unknown, status: number, req: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  })
}

// Stores an image into the private 'images' bucket. The only writer of
// stored objects (storage RLS has no client write policy), so the admin
// toggle, the size cap, the path shape, and ownership are all enforced here:
// channel uploads require the GM of the named channel, except character
// portraits, which any member of that channel may upload for themselves;
// room uploads (`{channelId}/rooms/{roomId}/…`) stay GM-only and the room must
// belong to that channel; profile uploads require the path owner to match the
// caller. Reads follow the room's audience for room paths (images_select).
// Responses use 200 with a discriminated `status` so the browser client can
// tell a store from a refusal without parsing non-2xx bodies.
//
// Uploads are NOT scanned for illegal material: there is no content-safety
// provider configured (a paid service the app cannot afford), and user reports
// reviewed by the admin are the safety net instead (see Terms §7).
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")

    if (!supabaseUrl || !serviceKey || !anonKey) {
      console.error("Missing Supabase configuration")
      return json({ error: "Internal server error" }, 500, req)
    }

    // verify_jwt = true means the platform has already validated the token, but
    // we still resolve the authenticated user. Identity comes from the verified
    // JWT, never from the request body.
    const authHeader = req.headers.get("authorization")
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Unauthorized" }, 401, req)
    }
    const accessToken = authHeader.slice("Bearer ".length)

    const serviceClient = createClient(supabaseUrl, serviceKey)
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    })

    const { data: { user }, error: userError } = await userClient.auth.getUser()
    if (userError || !user) {
      return json({ error: "Unauthorized" }, 401, req)
    }

    const form = await req.formData()
    const path = form.get("path")
    const scope = form.get("scope")
    const channelId = form.get("channelId")
    const file = form.get("file")
    const isProfileUpload = scope === "profile"
    if (typeof path !== "string" || !(file instanceof File) || (!isProfileUpload && typeof channelId !== "string")) {
      return json({ error: "Invalid request" }, 400, req)
    }

    if (isProfileUpload) {
      // Profile pictures are account-global and self-owned. Only the edge
      // function may write them, so enforce ownership here.
      if (!isValidProfileUploadPath(path, user.id)) {
        return json({ error: "Not authorized" }, 403, req)
      }
    } else {
      if (!isValidUploadPath(path, channelId as string)) {
        return json({ error: "Invalid upload path" }, 400, req)
      }

      // A room upload path must name a room of the same channel: the path is
      // authoritative (the client sends no separate room id), and a crafted
      // room id from another channel must never become an object under this one.
      const roomId = roomIdFromUploadPath(path)
      if (roomId) {
        const { data: room } = await serviceClient
          .from("sub_channels")
          .select("id, channel_id")
          .eq("id", roomId)
          .maybeSingle()
        if (!room || room.channel_id !== channelId) {
          return json({ error: "Invalid upload path" }, 400, req)
        }
      }

      if (isMemberPortraitPath(path, channelId as string)) {
        // Character portraits are member-owned: any member of the channel may
        // upload their own portrait. A blocked member keeps a row but no
        // access to the channel, so the row has to be active.
        const { data: membership } = await serviceClient
          .from("channel_members")
          .select("id")
          .eq("channel_id", channelId as string)
          .eq("user_id", user.id)
          .eq("is_blocked", false)
          .maybeSingle()
        if (!membership) {
          return json({ error: "Not authorized" }, 403, req)
        }
      } else {
        // Uploads are GM-only (storage.objects has no client write policy). The
        // service-role client bypasses RLS, so the same rule is enforced here.
        const { data: channel } = await serviceClient
          .from("channels")
          .select("id, gm_id")
          .eq("id", channelId as string)
          .single()
        if (!channel || channel.gm_id !== user.id) {
          return json({ error: "Not authorized" }, 403, req)
        }
      }
    }

    // Server-side gate mirroring the DB store-time trigger: disabled or
    // oversized uploads are refused here too. Checked before the bytes are
    // buffered. Fail closed if the settings cannot be read.
    const { data: settingRows, error: settingsError } = await serviceClient
      .from("app_settings")
      .select("key,value")
      .in("key", ["image_uploading_enabled", "image_max_size_mb"])
    if (settingsError) {
      console.error("Reading image upload settings failed:", settingsError)
      return json({ error: "Image uploads are temporarily unavailable." }, 503, req)
    }
    const guard = evaluateUploadGuards(settingRows ?? [], file.size)
    if (guard === "disabled") {
      return json({ error: "Image uploads are disabled" }, 403, req)
    }
    if (guard === "too_large") {
      return json({ error: "Image exceeds the size limit" }, 413, req)
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.byteLength === 0) {
      return json({ error: "Empty upload" }, 400, req)
    }
    if (!isJpegSignature(bytes)) {
      return json({ error: "Invalid image" }, 400, req)
    }

    const metadata = buildImageMetadata(form.get("width"), form.get("height"))
    const { error: uploadError } = await serviceClient.storage
      .from("images")
      .upload(path, bytes, {
        contentType: "image/jpeg",
        upsert: false,
        // Persist the intrinsic size so the chat can reserve the image's box
        // before it loads (mirrors the old client-side upload).
        ...(metadata ? { metadata } : {}),
      })
    if (uploadError) {
      console.error("Storage upload failed:", uploadError)
      return json({ error: "Internal server error" }, 500, req)
    }

    return json({ status: "stored", path }, 200, req)
  } catch (err) {
    console.error("Function error:", err)
    return json({ error: "Internal server error" }, 500, req)
  }
})
