import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useCharacter } from './useCharacter'
import { supabase } from '../../lib/supabase'

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn()
  }
}))

const fields = {
  character_name: 'Aria',
  character_sheet_url: null,
  character_notes: 'Scarred',
  attributes: { str: 3 }
}

describe('useCharacter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('updates the channel_members row fields', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(useCharacter().updateCharacter('m1', fields)).resolves.toBeNull()
    expect(supabase.from).toHaveBeenCalledWith('channel_members')
    expect(update).toHaveBeenCalledWith(fields)
    expect(eq).toHaveBeenCalledWith('id', 'm1')
  })

  it('passes the fields object straight through untouched', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await useCharacter().updateCharacter('m1', fields)
    expect(update).toHaveBeenCalledWith({
      character_name: 'Aria',
      character_sheet_url: null,
      character_notes: 'Scarred',
      attributes: { str: 3 }
    })
  })

  it('returns the update error so the caller keeps its throw flow', async () => {
    const updateError = new Error('update failed')
    const eq = vi.fn().mockResolvedValue({ error: updateError })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(useCharacter().updateCharacter('m1', fields)).resolves.toBe(updateError)
  })

  it('writes the portrait on its own row without touching the other character fields', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(useCharacter().updateCharacterAvatar('m1', 'chan/character/a.jpg')).resolves.toBeNull()
    expect(supabase.from).toHaveBeenCalledWith('channel_members')
    expect(update).toHaveBeenCalledWith({ character_avatar_url: 'chan/character/a.jpg' })
    expect(eq).toHaveBeenCalledWith('id', 'm1')
  })

  it('clears the portrait when the url is null', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await useCharacter().updateCharacterAvatar('m1', null)
    expect(update).toHaveBeenCalledWith({ character_avatar_url: null })
  })

  it('returns the avatar update error so the caller keeps its throw flow', async () => {
    const updateError = new Error('update failed')
    const eq = vi.fn().mockResolvedValue({ error: updateError })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(useCharacter().updateCharacterAvatar('m1', 'chan/character/a.jpg')).resolves.toBe(updateError)
  })

  // #855: the GM's removal must not clear a portrait the player replaced while
  // the confirmation was open, so it is a compare-and-set on the seen url.
  it('clears a portrait only while the row still holds the expected url', async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ id: 'm1' }], error: null })
    const urlEq = vi.fn().mockReturnValue({ select })
    const idEq = vi.fn().mockReturnValue({ eq: urlEq })
    const update = vi.fn().mockReturnValue({ eq: idEq })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(
      useCharacter().removeCharacterPortrait('m1', 'chan/character/a.jpg'),
    ).resolves.toEqual({ error: null, conflict: false })
    expect(supabase.from).toHaveBeenCalledWith('channel_members')
    expect(update).toHaveBeenCalledWith({ character_avatar_url: null })
    expect(idEq).toHaveBeenCalledWith('id', 'm1')
    expect(urlEq).toHaveBeenCalledWith('character_avatar_url', 'chan/character/a.jpg')
    expect(select).toHaveBeenCalledWith('id')
  })

  it('reports a conflict when no row matched the expected url', async () => {
    const select = vi.fn().mockResolvedValue({ data: [], error: null })
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ select }) }) })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(
      useCharacter().removeCharacterPortrait('m1', 'chan/character/a.jpg'),
    ).resolves.toEqual({ error: null, conflict: true })
  })

  it('returns the removal error and no conflict when the write fails', async () => {
    const updateError = new Error('update failed')
    const select = vi.fn().mockResolvedValue({ data: null, error: updateError })
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ select }) }) })
    vi.mocked(supabase.from).mockReturnValue({ update } as any)

    await expect(
      useCharacter().removeCharacterPortrait('m1', 'chan/character/a.jpg'),
    ).resolves.toEqual({ error: updateError, conflict: false })
  })
})
