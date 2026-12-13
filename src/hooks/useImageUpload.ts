import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { resizeImageFile } from '../lib/imageResize'
import { useAppSetting } from './useAppSetting'

const DEFAULT_MAX_SIZE_MB = 5

export interface ImageUploadApi {
  uploadEnabled: boolean
  settingsLoading: boolean
  uploading: boolean
  uploadImage: (file: File, folder: string, maxDimension?: number) => Promise<string | null>
}

// Uploads an image into a folder of the channel's private 'images' bucket:
// client-side resize, then hand the bytes to the upload-image edge function,
// which stores the object (returning its bare object path, signed at render
// time via useSignedImageUrl). Gated by the admin's image_uploading_enabled
// setting (off by default) and image_max_size_mb; the server enforces both
// again, and storage RLS gates reads to channel members.
//
// With a roomId the object goes under `{channelId}/rooms/{roomId}/` instead, so
// a picture shared in a GM-only or invited-only room is readable only by that
// room's audience (see images_select).
//
// Uploads are not scanned for illegal material: reported images are reviewed
// by the server admin instead (see Terms §7).
export function useImageUpload(channelId: string | undefined, roomId?: string | null): ImageUploadApi {
  const { value: uploadEnabled, loading: settingsLoading } = useAppSetting<boolean>('image_uploading_enabled', false)
  const { value: maxSizeMb } = useAppSetting<number>('image_max_size_mb', DEFAULT_MAX_SIZE_MB)
  // In-flight uploads per room ('' = Main). The composer survives a room switch,
  // so a single boolean would keep the new room spinning for a file it will never
  // receive; counting per room also survives overlapping uploads.
  const [inFlight, setInFlight] = useState<Record<string, number>>({})
  const roomKey = roomId ?? ''
  const uploading = (inFlight[roomKey] ?? 0) > 0

  const uploadImage = useCallback(async (file: File, folder: string, maxDimension?: number): Promise<string | null> => {
    if (!channelId) return null
    if (!file.type.startsWith('image/')) {
      throw new Error('Please choose an image file.')
    }
    if (!uploadEnabled) {
      throw new Error('Image uploads are disabled by the server admin')
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      throw new Error(`Image is too large (max ${maxSizeMb} MB)`)
    }

    setInFlight(prev => ({ ...prev, [roomKey]: (prev[roomKey] ?? 0) + 1 }))
    try {
      const { file: resized, width, height } = await resizeImageFile(file, maxDimension)
      const folderPath = roomId ? `${channelId}/rooms/${roomId}/${folder}` : `${channelId}/${folder}`
      const path = `${folderPath}/${crypto.randomUUID()}.jpg`

      const form = new FormData()
      form.append('path', path)
      form.append('channelId', channelId)
      form.append('file', resized)
      form.append('width', String(width))
      form.append('height', String(height))

      const { data, error: fnError } = await supabase.functions.invoke('upload-image', { body: form })
      if (fnError) throw new Error('Image upload failed. Please try again.')
      if (data?.status !== 'stored') throw new Error('Image upload failed. Please try again.')

      return path
    } finally {
      setInFlight(prev => {
        const next = { ...prev }
        const count = (next[roomKey] ?? 1) - 1
        if (count > 0) next[roomKey] = count
        else delete next[roomKey]
        return next
      })
    }
  }, [channelId, roomId, roomKey, uploadEnabled, maxSizeMb])

  return { uploadEnabled, settingsLoading, uploading, uploadImage }
}
