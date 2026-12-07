import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemberList } from './MemberList'
import { supabase } from '../../lib/supabase'
import { useMemberModeration } from './useMemberModeration'
import { useActivePlayers } from './useActivePlayers'

// EditCharacterModal still owns its own data layer, so the supabase mock
// stays; MemberList's moderation/away calls now go through the hook mock.
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn()
  }
}))

vi.mock('./useMemberModeration', () => ({
  useMemberModeration: vi.fn()
}))

vi.mock('./useActivePlayers', () => ({
  useActivePlayers: vi.fn()
}))

// The portrait upload lives in its own hook; the modal that embeds it is
// covered by its own test.
vi.mock('./useCharacterAvatar', () => ({
  useCharacterAvatar: vi.fn(() => ({
    uploadEnabled: true,
    settingsLoading: false,
    uploading: false,
    uploadPortrait: vi.fn(),
    removePortrait: vi.fn(),
  }))
}))

const successInsert = () => vi.fn().mockResolvedValue({ error: null })

// Portrait removal is a compare-and-set (#855): update → eq(id) → eq(url) → select.
// `data: []` is how the mock reports that the row no longer matched.
function mockPortraitRemoval(data: { id: string }[] = [{ id: 'm2' }], error: Error | null = null) {
  const select = vi.fn().mockResolvedValue({ data, error })
  const urlEq = vi.fn().mockReturnValue({ select })
  const idEq = vi.fn().mockReturnValue({ eq: urlEq })
  const update = vi.fn().mockReturnValue({ eq: idEq })
  vi.mocked(supabase.from).mockReturnValue({ update, insert: successInsert() } as any)
  return { update, idEq, urlEq }
}

const mockModerateMember = vi.fn()
const mockSetAway = vi.fn()
const mockSetActivePlayers = vi.fn()

// Editing state lives in ChannelView now; tests mirror that with a stateful
// wrapper so "Edit Character" still opens the modal.
function StatefulMemberList(props: any) {
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null)
  return <MemberList {...props} editingMemberId={editingMemberId} onEditMember={setEditingMemberId} onPortraitUpdate={props.onPortraitUpdate ?? vi.fn()} />
}

describe('MemberList', () => {
  const mockMembers: any[] = [
    {
      id: 'm1',
      user_id: 'u1',
      character_name: 'Hero',
      character_sheet_url: 'http://sheet',
      is_blocked: false,
      profile: { display_name: 'Player One' }
    },
    {
      id: 'm2',
      user_id: 'u2',
      character_name: 'Sidekick',
      is_blocked: false,
      profile: { display_name: 'Player Two' }
    },
    {
      id: 'm3',
      user_id: 'u3',
      character_name: 'Villain',
      is_blocked: true,
      profile: { display_name: 'Player Three' }
    }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    // Avoid reloading page during tests
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { reload: vi.fn() }
    })
    mockModerateMember.mockResolvedValue(null)
    mockSetAway.mockResolvedValue(null)
    mockSetActivePlayers.mockResolvedValue(null)
    vi.mocked(useMemberModeration).mockReturnValue({
      moderateMember: mockModerateMember,
      setAway: mockSetAway
    } as any)
    vi.mocked(useActivePlayers).mockReturnValue({
      setActivePlayers: mockSetActivePlayers
    } as any)
  })

  it('renders active and blocked members correctly with GM badge', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByText('Players — 2')).toBeInTheDocument()
    expect(screen.getByText('Hero')).toBeInTheDocument()
    expect(screen.getByText('Player One')).toBeInTheDocument()
    expect(screen.getByText('GM')).toBeInTheDocument() // Check GM badge
    expect(screen.getByText('Sheet')).toBeInTheDocument()

    expect(screen.getByText('Blocked — 1')).toBeInTheDocument()
    expect(screen.getByText('Villain')).toBeInTheDocument()
  })

  it('does not render a Sheet link for exotic-scheme URLs (defense in depth)', () => {
    const hostile = [{ ...mockMembers[0], id: 'm9', user_id: 'u9', character_sheet_url: 'javascript:alert(1)' }]
    render(<StatefulMemberList members={hostile} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByText('Hero')).toBeInTheDocument()
    expect(screen.queryByText('Sheet')).not.toBeInTheDocument()
  })

  it('sizes the member kebab to the 44px touch target', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    // Literal touch-target requirement (UX-1): 44px kebab (p-3 on a 20px
    // glyph), asserted literally so a sizing regression fails here.
    expect(screen.getByTestId('menu-btn-m1')).toHaveClass('p-3')
  })

  it('gives the kebab an accessible name containing the member character name', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    // #433 / audit P2-19: the bare-SVG kebab must expose which member it acts on.
    expect(screen.getByRole('button', { name: 'Member options for Hero' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Member options for Sidekick' })).toBeInTheDocument()
  })

  it('toggles aria-expanded on the kebab when the menu opens', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    const btn = screen.getByTestId('menu-btn-m2')
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes the open menu on Escape', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    const menu = screen.getByRole('menu', { name: 'Member options for Sidekick' })
    expect(menu).toBeInTheDocument()
    expect(within(menu).getAllByRole('menuitem').length).toBeGreaterThan(0)
    // Menu items are touch-first controls: 44px floor, asserted literally.
    for (const item of within(menu).getAllByRole('menuitem')) {
      expect(item.className).toContain('min-h-11')
    }

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('allows editing own character', async () => {
    const mockEq = vi.fn().mockResolvedValue({ error: null })
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq })
    vi.mocked(supabase.from).mockReturnValue({ update: mockUpdate, insert: successInsert() } as any)
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Edit Character'))
    
    const nameInput = screen.getByDisplayValue('Sidekick')
    fireEvent.change(nameInput, { target: { value: 'Super Sidekick' } })

    fireEvent.click(screen.getByText('Save'))

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        character_name: 'Super Sidekick',
        character_sheet_url: null
      }))
      expect(mockEq).toHaveBeenCalledWith('id', 'm2')
      expect(mockOnUpdate).toHaveBeenCalled()
    })
  })

  it('closes the edit character modal via Cancel', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Edit Character'))
    expect(screen.getByDisplayValue('Sidekick')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByDisplayValue('Sidekick')).not.toBeInTheDocument()
  })

  it('opens a roster portrait in the fullscreen viewer', () => {
    const withPortrait = mockMembers.map(m => m.id === 'm2' ? { ...m, character_avatar_url: 'https://example.com/portrait.png' } : m)

    render(<StatefulMemberList members={withPortrait} isGM={false} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByRole('button', { name: "View Sidekick's portrait fullscreen" }))

    expect(screen.getByRole('dialog', { name: "Sidekick's portrait" })).toBeInTheDocument()
    expect(screen.getByAltText("Sidekick's portrait")).toHaveAttribute('src', 'https://example.com/portrait.png')
  })

  // #743: the GM can remove another member's portrait, but never upload one.
  it('lets the GM remove another member’s portrait', async () => {
    const { update, urlEq } = mockPortraitRemoval()
    const mockOnUpdate = vi.fn()
    const mockOnPortraitUpdate = vi.fn()
    const withPortrait = mockMembers.map(m => m.id === 'm2' ? { ...m, character_avatar_url: 'https://example.com/portrait.png' } : m)

    render(<StatefulMemberList members={withPortrait} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} onPortraitUpdate={mockOnPortraitUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Portrait' }))

    // #855: removal asks first instead of firing on the menu tap.
    const dialog = screen.getByRole('dialog', { name: 'Remove this portrait?' })
    expect(update).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove portrait' }))

    await waitFor(() => {
      expect(update).toHaveBeenCalledWith({ character_avatar_url: null })
      // Cleared only while the row still holds the picture the GM saw.
      expect(urlEq).toHaveBeenCalledWith('character_avatar_url', 'https://example.com/portrait.png')
      // The roster refreshes on its own: a full refetch would swap the whole
      // view for a skeleton.
      expect(mockOnPortraitUpdate).toHaveBeenCalled()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('does not remove the portrait when the confirmation is cancelled', () => {
    const mockUpdate = vi.fn()
    const mockOnPortraitUpdate = vi.fn()
    vi.mocked(supabase.from).mockReturnValue({ update: mockUpdate, insert: successInsert() } as any)
    const withPortrait = mockMembers.map(m => m.id === 'm2' ? { ...m, character_avatar_url: 'https://example.com/portrait.png' } : m)

    render(<StatefulMemberList members={withPortrait} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} onPortraitUpdate={mockOnPortraitUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Portrait' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Remove this portrait?' })).not.toBeInTheDocument()
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(mockOnPortraitUpdate).not.toHaveBeenCalled()
  })

  it('keeps a portrait the player replaced before the confirmation landed', async () => {
    // #855: the write is conditional on the url the GM saw, so a replacement
    // uploaded during the prompt matches zero rows instead of being cleared.
    const { update, urlEq } = mockPortraitRemoval([])
    const mockOnPortraitUpdate = vi.fn()
    const withPortrait = mockMembers.map(m => m.id === 'm2' ? { ...m, character_avatar_url: 'https://example.com/portrait.png' } : m)

    render(<StatefulMemberList members={withPortrait} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} onPortraitUpdate={mockOnPortraitUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Portrait' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove this portrait?' })).getByRole('button', { name: 'Remove portrait' }))

    expect(await screen.findByText('Their portrait changed — nothing was removed.')).toBeInTheDocument()
    expect(update).toHaveBeenCalledWith({ character_avatar_url: null })
    expect(urlEq).toHaveBeenCalledWith('character_avatar_url', 'https://example.com/portrait.png')
    // Refresh anyway: the roster the GM is looking at is the stale one.
    expect(mockOnPortraitUpdate).toHaveBeenCalled()
  })

  it('never offers Remove Portrait to a plain member', () => {
    const withPortrait = mockMembers.map(m => m.id === 'm2' ? { ...m, character_avatar_url: 'https://example.com/portrait.png' } : m)

    render(<StatefulMemberList members={withPortrait} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    expect(screen.queryByRole('menuitem', { name: 'Remove Portrait' })).not.toBeInTheDocument()
  })

  it('offers Remove Portrait to the GM only when the member has a portrait', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    expect(screen.queryByRole('menuitem', { name: 'Remove Portrait' })).not.toBeInTheDocument()
  })

  it('allows GM to block player', async () => {
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Block Player'))

    // In-app confirmation opens instead of window.confirm
    expect(screen.getByRole('dialog', { name: 'Block this player?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))

    await waitFor(() => {
      expect(mockModerateMember).toHaveBeenCalledWith('c1', 'm2', 'block')
      expect(mockOnUpdate).toHaveBeenCalled()
    })
  })

  it('does not block when the confirmation is cancelled', async () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Block Player'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(mockModerateMember).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Block this player?' })).not.toBeInTheDocument()
  })

  it('allows GM to unblock a player', async () => {
    mockModerateMember.mockResolvedValue(null)
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }))

    await waitFor(() => {
      expect(mockModerateMember).toHaveBeenCalledWith('c1', 'm3', 'unblock')
      expect(mockOnUpdate).toHaveBeenCalled()
    })
  })

  it('handles unblock member error', async () => {
    mockModerateMember.mockResolvedValue(new Error('DB Error'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(screen.getByText('Failed to unblock member.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('handles update member error', async () => {
    const mockEq = vi.fn().mockResolvedValue({ error: new Error('DB Error') })
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq })
    vi.mocked(supabase.from).mockReturnValue({ update: mockUpdate, insert: successInsert() } as any)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={false}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m1'))
    fireEvent.click(screen.getByText('Edit Character'))
    
    const nameInput = screen.getByDisplayValue('Hero')
    fireEvent.change(nameInput, { target: { value: 'Super Hero' } })

    fireEvent.click(screen.getByText('Save'))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('handles block member error', async () => {
    mockModerateMember.mockResolvedValue(new Error('DB Error'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true}  gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Block Player'))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(screen.getByText('Failed to block member.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('allows GM to kick player', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Kick Player'))
    fireEvent.click(screen.getByRole('button', { name: 'Kick' }))

    await waitFor(() => {
      expect(mockModerateMember).toHaveBeenCalledWith('c1', 'm2', 'kick')
      expect(mockOnUpdate).toHaveBeenCalled()
    })
  })

  it('allows player to leave channel', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Leave Channel'))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      expect(mockModerateMember).toHaveBeenCalledWith('c1', 'm2', 'leave')
    })
  })

  it('handles kick member error', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    mockModerateMember.mockResolvedValue(new Error('err'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Kick Player'))
    fireEvent.click(screen.getByRole('button', { name: 'Kick' }))

    await waitFor(() => {
      expect(screen.getByText('Failed to kick member.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('handles leave channel error', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    mockModerateMember.mockResolvedValue(new Error('err'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })
    
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Leave Channel'))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      expect(screen.getByText('Failed to leave channel.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('hides kick and block options for GM', () => {
    // Setup where we are isGM but the GM ID is set to another user (edge case/co-GM)
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u2" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })
    
    // Open menu for m2 (who is the GM here)
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    
    // The options should not exist in the DOM
    expect(screen.queryByText('Block Player')).not.toBeInTheDocument()
    expect(screen.queryByText('Kick Player')).not.toBeInTheDocument()
  })

  it('shows Set as Active Player on a player menu for the GM', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))

    const menu = screen.getByRole('menu', { name: 'Member options for Sidekick' })
    expect(within(menu).getByText('Set as Active Player')).toBeInTheDocument()
  })

  it('sets exactly the tapped player as active and refreshes', async () => {
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Set as Active Player'))

    // Replace semantics (#549): the active set becomes exactly this player.
    await waitFor(() => {
      expect(mockSetActivePlayers).toHaveBeenCalledWith('c1', ['u2'])
      expect(mockOnUpdate).toHaveBeenCalled()
    })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('hides Set as Active Player from non-GMs', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))

    expect(screen.queryByText('Set as Active Player')).not.toBeInTheDocument()
  })

  it('hides Set as Active Player on the GM row itself', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u2" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    // m2 is the GM here: same visibility guard as Kick/Block.
    fireEvent.click(screen.getByTestId('menu-btn-m2'))

    expect(screen.queryByText('Set as Active Player')).not.toBeInTheDocument()
  })

  it('hides Set as Active Player on the GM own row', () => {
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    // m1 is the GM own row: the !isMe guard hides the whole GM block.
    fireEvent.click(screen.getByTestId('menu-btn-m1'))

    expect(screen.queryByText('Set as Active Player')).not.toBeInTheDocument()
  })

  it('disables the item while a set-active request is in flight', () => {
    // Never-resolving RPC: serializes rapid taps on different players so two
    // clear-then-set calls cannot commit out of click order.
    mockSetActivePlayers.mockReturnValueOnce(new Promise(() => {}))
    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Set as Active Player'))

    // Menu closed on tap; reopening while pending shows a disabled item.
    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    expect(screen.getByText('Set as Active Player')).toBeDisabled()
    expect(mockSetActivePlayers).toHaveBeenCalledTimes(1)
  })

  it('handles set active player error', async () => {
    mockSetActivePlayers.mockResolvedValue(new Error('denied'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Set as Active Player'))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(screen.getByText('Failed to set active player.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('shows AFK badge and away message for away members', () => {
    const members: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', is_blocked: false, is_away: true, away_message: 'Away until Monday', profile: { display_name: 'Player One' } },
      { id: 'm2', user_id: 'u2', character_name: 'Sidekick', is_blocked: false, is_away: false, away_message: null, profile: { display_name: 'Player Two' } }
    ]
    render(<StatefulMemberList members={members} isGM={true} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByText('AFK')).toBeInTheDocument()
    expect(screen.getByText('Away until Monday')).toBeInTheDocument()
    expect(screen.getAllByText('AFK')).toHaveLength(1)
  })

  it('allows marking self as away with an away message', async () => {
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    const sheet = screen.getByRole('dialog', { name: 'Mark Away (AFK)' })
    fireEvent.change(within(sheet).getByLabelText('Away message (optional)'), { target: { value: 'Back on Thursday' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Mark Away' }))

    await waitFor(() => {
      expect(mockSetAway).toHaveBeenCalledWith('m2', true, 'Back on Thursday')
      expect(mockOnUpdate).toHaveBeenCalled()
      expect(screen.queryByRole('dialog', { name: 'Mark Away (AFK)' })).not.toBeInTheDocument()
    })
  })

  it('prefills the away sheet with the previous away message', () => {
    const members: any[] = mockMembers.map(m => m.id === 'm2' ? { ...m, away_message: 'Stale message' } : m)
    render(<StatefulMemberList members={members} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    expect(within(screen.getByRole('dialog', { name: 'Mark Away (AFK)' })).getByLabelText('Away message (optional)')).toHaveValue('Stale message')
  })

  it('caps the away message at input via maxLength', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    const input = within(screen.getByRole('dialog', { name: 'Mark Away (AFK)' })).getByLabelText('Away message (optional)')
    expect(input).toHaveAttribute('maxLength', '200')
    expect(mockSetAway).not.toHaveBeenCalled()
  })

  it('marks away with an empty message as null', async () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Mark Away (AFK)' })).getByRole('button', { name: 'Mark Away' }))

    await waitFor(() => {
      expect(mockSetAway).toHaveBeenCalledWith('m2', true, null)
    })
  })

  it('allows marking self as back (clears away)', async () => {
    const mockOnUpdate = vi.fn()

    const members: any[] = mockMembers.map(m => m.id === 'm2' ? { ...m, is_away: true, away_message: 'BRB' } : m)
    render(<StatefulMemberList members={members} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Back (Available)'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mockSetAway).toHaveBeenCalledWith('m2', false, null)
      expect(mockOnUpdate).toHaveBeenCalled()
    })
  })

  it('cancels away marking without changing status', () => {
    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Mark Away (AFK)' })).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Mark Away (AFK)' })).not.toBeInTheDocument()
    expect(mockSetAway).not.toHaveBeenCalled()
  })

  it('handles toggle away error', () => {
    mockSetAway.mockResolvedValue(new Error('DB Error'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockOnUpdate = vi.fn()

    render(<StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={mockOnUpdate} />, { wrapper: MemoryRouter })

    fireEvent.click(screen.getByTestId('menu-btn-m2'))
    fireEvent.click(screen.getByText('Mark Away (AFK)'))

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Mark Away (AFK)' })).getByRole('button', { name: 'Mark Away' }))

    return waitFor(() => {
      expect(mockSetAway).toHaveBeenCalledWith('m2', true, null)
      expect(screen.getByText('Failed to update away status.')).toBeInTheDocument()
      expect(mockOnUpdate).not.toHaveBeenCalled()
    })
  })

  it('renders character notes as plain text', () => {
    const members: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Hero', character_notes: 'Wary of goblins.', is_blocked: false, profile: { display_name: 'Player One' } },
      { id: 'm2', user_id: 'u2', character_name: 'Sidekick', is_blocked: false, profile: { display_name: 'Player Two' } }
    ]
    render(<StatefulMemberList members={members} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByText('Wary of goblins.')).toBeInTheDocument()
  })

  it('lists the GM first, then players by character name case-insensitively (#571)', () => {
    const members: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Zara', is_blocked: false, profile: { display_name: 'Player One' } },
      { id: 'm2', user_id: 'u2', character_name: 'arden', is_blocked: false, profile: { display_name: 'Player Two' } },
      { id: 'm3', user_id: 'u3', character_name: 'Bobby', is_blocked: false, profile: { display_name: 'Player Three' } },
      { id: 'm4', user_id: 'u4', character_name: 'Grandmaster', is_blocked: false, profile: { display_name: 'The GM' } },
    ]
    render(<StatefulMemberList members={members} isGM={true} gmId="u4" myUserId="u2" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    // The GM row keeps the accessibility label as its probe: the button order
    // follows the DOM order of the roster.
    const labels = screen.getAllByRole('button', { name: /Member options for/ }).map(b => b.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Member options for Grandmaster',
      'Member options for arden',
      'Member options for Bobby',
      'Member options for Zara',
    ])
  })

  it('lists blocked members by character name (#571)', () => {
    const members: any[] = [
      { id: 'm1', user_id: 'u1', character_name: 'Zara', is_blocked: true, profile: { display_name: 'Player One' } },
      { id: 'm2', user_id: 'u2', character_name: 'arden', is_blocked: true, profile: { display_name: 'Player Two' } },
      { id: 'm3', user_id: 'u3', character_name: 'Hero', is_blocked: false, profile: { display_name: 'Player Three' } },
    ]
    render(<StatefulMemberList members={members} isGM={true} gmId="u3" myUserId="u3" channelId="c1" onUpdate={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByText('Blocked — 2')).toBeInTheDocument()
    const blockedHeading = screen.getByText('Blocked — 2').closest('div')!.parentElement!
    const names = Array.from(blockedHeading.querySelectorAll('ul p')).map(p => p.textContent)
    expect(names.filter(n => n === 'arden' || n === 'Zara')).toEqual(['arden', 'Zara'])
  })

  describe('whisper shortcut (#632)', () => {
    it('offers Whisper to the GM on another member row and reports the target user id', () => {
      const onWhisperTo = vi.fn()
      render(
        <StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} canWhisper={true} onWhisperTo={onWhisperTo} />,
        { wrapper: MemoryRouter },
      )

      fireEvent.click(screen.getByTestId('menu-btn-m2'))
      const menu = screen.getByRole('menu', { name: 'Member options for Sidekick' })
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Whisper' }))

      expect(onWhisperTo).toHaveBeenCalledWith('u2')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })

    it('offers Whisper to a player on another member row', () => {
      const onWhisperTo = vi.fn()
      render(
        <StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} canWhisper={true} onWhisperTo={onWhisperTo} />,
        { wrapper: MemoryRouter },
      )

      fireEvent.click(screen.getByTestId('menu-btn-m1'))
      fireEvent.click(within(screen.getByRole('menu', { name: 'Member options for Hero' })).getByRole('menuitem', { name: 'Whisper' }))

      expect(onWhisperTo).toHaveBeenCalledWith('u1')
    })

    it('hides Whisper when the room turns whispers off', () => {
      render(
        <StatefulMemberList members={mockMembers} isGM={true} gmId="u1" myUserId="u1" channelId="c1" onUpdate={vi.fn()} canWhisper={false} onWhisperTo={vi.fn()} />,
        { wrapper: MemoryRouter },
      )

      fireEvent.click(screen.getByTestId('menu-btn-m2'))
      expect(screen.queryByRole('menuitem', { name: 'Whisper' })).not.toBeInTheDocument()
    })

    it('does not offer Whisper on your own row', () => {
      render(
        <StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} canWhisper={true} onWhisperTo={vi.fn()} />,
        { wrapper: MemoryRouter },
      )

      fireEvent.click(screen.getByTestId('menu-btn-m2'))
      expect(screen.queryByRole('menuitem', { name: 'Whisper' })).not.toBeInTheDocument()
    })

    it('renders no kebab for another member when whispers are off', () => {
      render(
        <StatefulMemberList members={mockMembers} isGM={false} gmId="u1" myUserId="u2" channelId="c1" onUpdate={vi.fn()} canWhisper={false} onWhisperTo={vi.fn()} />,
        { wrapper: MemoryRouter },
      )

      expect(screen.queryByTestId('menu-btn-m1')).not.toBeInTheDocument()
    })
  })
})
