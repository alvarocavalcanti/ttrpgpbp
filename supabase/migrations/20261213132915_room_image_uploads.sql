-- #891: images uploaded inside a room.
--
-- Room uploads live at `{channelId}/rooms/{roomId}/{message|npc}/{uuid}.jpg`
-- (see useImageUpload and upload-image). Until now `images_select` admitted any
-- channel member for every object under the channel id, which was correct while
-- images existed only in Main. A room can be GM-only or invited-only, and its
-- messages are already gated by can_view_sub_channel(); its images must follow
-- the same audience or a GM's private handout would be readable — and listable
-- — by every channel member.
--
-- The room branch reads the room id from the path and asks the same helper the
-- messages policy uses, so audience changes apply immediately. It also requires
-- membership of the channel named in the path, so a hand-crafted path pairing
-- this channel with a room of another one can never be read (the writer rejects
-- that pairing too). The UUID regex runs before the cast: a malformed segment
-- must be invisible, never raise inside a storage policy. `IS DISTINCT FROM`
-- keeps a NULL second segment from falling into the legacy membership branch.

DROP POLICY IF EXISTS "images_select" ON storage.objects;
CREATE POLICY "images_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'images'
    AND (
      (storage.foldername(name))[2] = 'profile'
      OR is_server_admin()
      OR (
        (storage.foldername(name))[2] = 'rooms'
        AND (storage.foldername(name))[3] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND is_channel_member(((storage.foldername(name))[1])::uuid)
        AND can_view_sub_channel(((storage.foldername(name))[3])::uuid)
      )
      OR (
        (storage.foldername(name))[2] IS DISTINCT FROM 'rooms'
        AND is_channel_member(((storage.foldername(name))[1])::uuid)
      )
    )
  );
