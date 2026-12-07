import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { MessageItem } from './MessageItem'
import { proseParchment, proseParchmentBase, proseParchmentEmphasis, proseAmber } from './composerChip'

describe('MessageItem', () => {
  it('renders system message correctly', () => {
    const msg: any = { type: 'system', content: 'Hero joined the game' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('Hero joined the game')).toBeInTheDocument()
  })

  it('renders NPC message with NPC name and portrait', () => {
    const msg: any = {
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://example.com/king.png',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('Goblin King')).toBeInTheDocument()
    expect(screen.getByText('Trespassers!')).toBeInTheDocument()
    const avatar = container.querySelector('img[src="https://example.com/king.png"]')
    expect(avatar).not.toBeNull()
  })

  it('inverts game-icons NPC portraits in dark mode but not uploaded images', () => {
    const icon: any = {
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://api.iconify.design/game-icons/goblin-head.svg',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    const { container } = render(<MessageItem message={icon} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(container.querySelector('img[src="https://api.iconify.design/game-icons/goblin-head.svg"]')).toHaveClass('dark:invert')

    const uploaded: any = {
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://example.com/king.png',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    const { container: c2 } = render(<MessageItem message={uploaded} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(c2.querySelector('img[src="https://example.com/king.png"]')).not.toHaveClass('dark:invert')
  })

  it('allows the GM author to edit an NPC message within the edit window', async () => {
    const mockOnEdit = vi.fn().mockResolvedValue(undefined)
    const msg: any = {
      id: 'n1',
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://example.com/king.png',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    render(<MessageItem message={msg} currentUserId="gm1" isGM={true} onEdit={mockOnEdit} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Edit'))
    fireEvent.change(screen.getByDisplayValue('Trespassers!'), { target: { value: 'Intruders!' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockOnEdit).toHaveBeenCalledWith('n1', 'Intruders!'))
  })

  it('hides edit for the author once the 15-minute window passes', () => {
    const msg: any = {
      id: 'm-old',
      type: 'regular',
      content: 'Ancient history',
      created_at: new Date(Date.now() - 16 * 60 * 1000).toISOString(),
      sender_id: 'u1',
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByLabelText('Edit')).not.toBeInTheDocument()
  })

  it('removes edit when the 15-minute window expires while mounted', async () => {
    vi.useFakeTimers()
    try {
      const msg: any = {
        id: 'm-expiring',
        type: 'regular',
        content: 'Ticking clock',
        created_at: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
        sender_id: 'u1',
      }
      render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
      expect(screen.getByLabelText('Edit')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(61 * 1000)
      })
      expect(screen.queryByLabelText('Edit')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('caps message edits at 4000 characters', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Short message',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Edit'))
    expect(screen.getByDisplayValue('Short message')).toHaveAttribute('maxLength', '4000')
  })

  it('renders scene message correctly', () => {
    const msg: any = { type: 'scene', content: 'You enter a dark tavern' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('You enter a dark tavern')).toBeInTheDocument()
  })

  it('allows GM to edit and delete a scene message', async () => {
    const mockOnEdit = vi.fn().mockResolvedValue(undefined)
    const mockOnDelete = vi.fn().mockResolvedValue(undefined)
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u1' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={mockOnEdit} onDelete={mockOnDelete} />)
    expect(screen.getByText('You enter a dark tavern')).toBeInTheDocument()

    // GM can delete, via the in-app confirmation
    fireEvent.click(screen.getByLabelText('Delete'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(mockOnDelete).toHaveBeenCalledWith('s1'))

    // GM can edit
    fireEvent.click(screen.getByLabelText('Edit'))
    const textarea = screen.getByDisplayValue('You enter a dark tavern')
    fireEvent.change(textarea, { target: { value: 'A storm rolls in' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockOnEdit).toHaveBeenCalledWith('s1', 'A storm rolls in'))
  })

  it('does not show edit/delete for scene messages to non-GM non-author', () => {
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u2' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Edit')).not.toBeInTheDocument()
  })

  it('hides scene action row for a deleted scene message, even for the GM', () => {
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u1', is_deleted: true }
    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Message actions')).not.toBeInTheDocument()
  })

  it('hides scene action row while a scene message is pending', () => {
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u1', pending: true }
    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Message actions')).not.toBeInTheDocument()
  })

  it('hides scene action row while editing', () => {
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u1' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={vi.fn().mockResolvedValue(undefined)} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Edit'))
    expect(screen.getByDisplayValue('You enter a dark tavern')).toBeInTheDocument()
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Message actions')).not.toBeInTheDocument()
  })

  it('allows replying to a scene message', () => {
    const mockOnReply = vi.fn()
    const msg: any = { id: 's1', type: 'scene', content: 'You enter a dark tavern', created_at: new Date().toISOString(), sender_id: 'u2' }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={mockOnReply} />)
    fireEvent.click(screen.getByLabelText('Reply'))
    expect(mockOnReply).toHaveBeenCalledWith(msg)
  })

  it('renders dice_roll message correctly', () => {
    const msg: any = { 
      type: 'dice_roll', 
      content: 'Rolled 1d20: **15**',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('Hero rolled dice')).toBeInTheDocument()
    expect(screen.getByText('15').tagName).toBe('STRONG')
  })

  it('boxes each rolled die face in the dice card (#796)', async () => {
    const dice: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20+6: `6` + 6 = **12**',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={dice} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)

    const die = await screen.findByText('6')
    expect(die.tagName).toBe('CODE')
    const card = die.closest('.prose-chat')
    expect(card?.className).toContain('[&_code]:border-surface-300')
    expect(card?.className).toContain('[&_code]:before:content-none')

    // Regular messages keep today's plain inline code (the chip styling is
    // scoped to the dice card's prose container).
    const regular: any = {
      type: 'regular',
      content: 'run `npm test` first',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(<MessageItem message={regular} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const code = await waitFor(() => {
      const el = container.querySelector('.prose-chat code')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(code.closest('.prose-chat')?.className).not.toContain('[&_code]:border')
  })

  it('renders dice roll content at the same font size as regular messages (#500)', () => {
    const msg: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20: **15**',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    // The dice card wrapper must use the normal message text scale, not a
    // larger one (regression #500). Base message scale is the #528 chat scale.
    const content = screen.getByText('15').closest('div')
    expect(content?.className).toContain('text-[1.0625rem]')
    expect(content?.className).toContain('leading-relaxed')
    expect(content?.className).not.toContain('text-lg')
  })

  it('renders the regular message body at the chat scale (#528)', () => {
    const msg: any = {
      type: 'regular',
      content: '**Bold** text',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    // Literal chat scale (DAMP): an accidental retune of the shared constant
    // must fail here. leading-relaxed is required — dropping text-base's
    // 1.5rem line-height would let prose's unitless 1.714 take over.
    const prose = container.querySelector('.prose')
    expect(prose?.className).toContain('text-[1.0625rem]')
    expect(prose?.className).toContain('leading-relaxed')
    expect(prose?.className).not.toContain('text-base')
  })

  it('floats the mobile actions over the row instead of narrowing the text column (#528)', () => {
    const msg: any = {
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    // The ⋯ button no longer reserves a flex column on mobile: it is
    // absolutely positioned over the row's top-right, so the message column
    // flows to the row's padded edge. Desktop keeps the icon row in flow.
    const wrapper = screen.getByLabelText('Message actions').parentElement
    expect(wrapper?.className).toContain('absolute')
    expect(wrapper?.className).toContain('right-2')
    expect(wrapper?.className).toContain('top-2')
    expect(wrapper?.className).toContain('sm:static')
    // Only the sender/timestamp line yields to the overlay: it reserves the
    // 32px button width on mobile (pr-8) and nothing on desktop.
    const meta = screen.getByText('Hero').closest('div')
    expect(meta?.className).toContain('pr-8')
    expect(meta?.className).toContain('sm:pr-0')
  })

  it('floats the dice-card actions over the row on mobile too (#528)', () => {
    const msg: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20: **15**',
      sender: { display_name: 'Hero' }
    }
    // Dice rolls offer reactions only (#524): onToggleReaction is what
    // produces the actions wrapper here.
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={vi.fn()} />)
    // Same anchor as regular messages (#535): mirroring the dice card's own
    // padding (px-4/py-3) here put the ⋯ 8px left of the regular column, so
    // both branches must stay literal-identical. The literals are pinned
    // here as well (DAMP: test the strings, not the shared constant).
    const wrapper = screen.getByLabelText('Message actions').parentElement
    expect(wrapper?.className).toContain('absolute')
    expect(wrapper?.className).toContain('right-2')
    expect(wrapper?.className).toContain('top-2')
    expect(wrapper?.className).toContain('sm:static')
    const label = screen.getByText('Hero rolled dice').closest('div')
    expect(label?.className).toContain('pr-8')
    expect(label?.className).toContain('sm:pr-0')
  })

  it('anchors the dice-card and regular actions in one column (#535)', () => {
    // Drift guard: a per-branch offset change that edits both literals in
    // lockstep would still pass the two tests above, so assert the two
    // branches produce the identical wrapper class.
    const regular: any = {
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { unmount } = render(<MessageItem message={regular} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    const regularWrapper = screen.getByLabelText('Message actions').parentElement?.className
    // Guard the guard: a missing wrapper yields undefined on both sides and
    // would make the equality below pass vacuously.
    expect(regularWrapper).toBeTruthy()
    unmount()
    const dice: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20: **15**',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={dice} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={vi.fn()} />)
    const diceWrapper = screen.getByLabelText('Message actions').parentElement?.className
    expect(diceWrapper).toBeTruthy()
    expect(diceWrapper).toBe(regularWrapper)
  })

  it('shows the reply context on a dice_roll message and jumps to the source', () => {
    const mockOnJump = vi.fn()
    const msg: any = {
      id: 'r1',
      type: 'dice_roll',
      content: 'Rolled 1d20: **7**',
      sender: { display_name: 'Hero' },
      reply: { id: 'm1', content: 'Roll a STR Check', sender_id: 'u2', is_deleted: false, type: 'regular' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onJumpToMessage={mockOnJump} members={[{ user_id: 'u2', character_name: 'GM' }]} />)
    expect(screen.getByText('Replying to GM')).toBeInTheDocument()
    expect(screen.getByText('Roll a STR Check')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Replying to GM'))
    expect(mockOnJump).toHaveBeenCalledWith('m1')
  })

  it('renders regular message with markdown', () => {
    const msg: any = { 
      type: 'regular', 
      content: '**Bold** text',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('Bold').tagName).toBe('STRONG')
    expect(screen.getByText('Hero')).toBeInTheDocument()
  })

  // #743: the per-channel character portrait wins over the account picture.
  it('shows the channel portrait instead of the account picture', () => {
    const msg: any = {
      id: 'm-avatar',
      type: 'regular',
      content: 'Hello',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero', avatar_url: 'https://example.com/account.png' }
    }
    const { container } = render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u2', character_name: 'Hero', character_avatar_url: 'https://example.com/portrait.png' }]}
      />
    )
    expect(container.querySelector('img[src="https://example.com/portrait.png"]')).not.toBeNull()
    expect(container.querySelector('img[src="https://example.com/account.png"]')).toBeNull()
  })

  it('falls back to the account picture when there is no channel portrait', () => {
    const msg: any = {
      id: 'm-avatar-2',
      type: 'regular',
      content: 'Hello',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero', avatar_url: 'https://example.com/account.png' }
    }
    const { container } = render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u2', character_name: 'Hero' }]}
      />
    )
    expect(container.querySelector('img[src="https://example.com/account.png"]')).not.toBeNull()
  })

  it('opens a player portrait in the fullscreen viewer', () => {
    const msg: any = {
      id: 'm-avatar-viewer',
      type: 'regular',
      content: 'Hello',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero', avatar_url: null }
    }
    render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u2', character_name: 'Hero', character_avatar_url: 'https://example.com/portrait.png' }]}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: "View Hero's portrait fullscreen" }))

    expect(screen.getByRole('dialog', { name: "Hero's portrait" })).toBeInTheDocument()
    expect(screen.getByAltText("Hero's portrait")).toHaveAttribute('src', 'https://example.com/portrait.png')
  })

  it('inverts a black game-icons portrait in the fullscreen viewer', () => {
    const msg: any = {
      id: 'n-avatar-icon',
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://api.iconify.design/game-icons/goblin-head.svg',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: "View Goblin King's portrait fullscreen" }))

    // The viewer backdrop is black in both themes; the icon must be white.
    expect(screen.getByAltText("Goblin King's portrait")).toHaveClass('invert')
  })

  it('opens an NPC portrait in the fullscreen viewer', () => {
    const msg: any = {
      id: 'n-avatar-viewer',
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://example.com/king.png',
      created_at: new Date().toISOString(),
      sender_id: 'gm1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: "View Goblin King's portrait fullscreen" }))

    expect(screen.getByRole('dialog', { name: "Goblin King's portrait" })).toBeInTheDocument()
    expect(screen.getByAltText("Goblin King's portrait")).toHaveAttribute('src', 'https://example.com/king.png')
  })

  it('falls back to the character initial when there is no picture at all', () => {
    const msg: any = {
      id: 'm-avatar-3',
      type: 'regular',
      content: 'Hello',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u2', character_name: 'Hero' }]}
      />
    )
    expect(container.querySelector('img')).toBeNull()
    // The initial sits in the avatar box, not anywhere in the message text.
    expect(container.querySelector('div.h-10.w-10')?.textContent).toBe('H')
  })

  it('keeps the NPC portrait even when the sender has a channel portrait', () => {
    const msg: any = {
      id: 'm-avatar-4',
      type: 'npc',
      content: 'Trespassers!',
      npc_name: 'Goblin King',
      npc_avatar_url: 'https://example.com/king.png',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    const { container } = render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u2', character_name: 'Hero', character_avatar_url: 'https://example.com/portrait.png' }]}
      />
    )
    expect(container.querySelector('img[src="https://example.com/king.png"]')).not.toBeNull()
    expect(container.querySelector('img[src="https://example.com/portrait.png"]')).toBeNull()
  })

  it('renders ||spoilers|| hidden and reveals them on click (#709)', async () => {
    const msg: any = {
      id: 'm-spoiler',
      type: 'regular',
      content: 'Look out ||the bridge is trapped|| today',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const control = await screen.findByRole('button', { name: /spoiler/i })
    expect(control.textContent).toContain('the bridge is trapped')
    fireEvent.click(control)
    expect(screen.queryByRole('button', { name: /spoiler/i })).toBeNull()
    expect(screen.getByText('the bridge is trapped')).toBeInTheDocument()
  })

  it('keeps dice chips working next to a spoiler (#709)', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm-dice-spoiler',
      type: 'regular',
      content: 'Roll 1d20 for ||the hidden door||',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm-dice-spoiler')
    expect(await screen.findByRole('button', { name: /spoiler/i })).toBeInTheDocument()
  })

  it('hides dice rolled inside a spoiler until revealed (#709)', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm-dice-inside',
      type: 'regular',
      content: 'Secret: ||roll 1d20||',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    // The dice chip hides inside the spoiler: no `||` leaks, no chip yet.
    expect(screen.queryByText(/\|\|/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '1d20' })).not.toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: /spoiler/i }))
    fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm-dice-inside')
  })

  it('never leaks spoiler secrets in the reply quote (#709)', () => {
    const msg: any = {
      id: 'r-spoiler',
      type: 'regular',
      content: 'noted',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
      reply: { id: 'm1', content: 'Pull ||the hidden lever|| now', sender_id: 'u2', is_deleted: false, type: 'regular' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} members={[{ user_id: 'u2', character_name: 'GM' }]} />)
    expect(screen.getByText('Replying to GM')).toBeInTheDocument()
    expect(screen.getByText('Pull (spoiler) now')).toBeInTheDocument()
    expect(screen.queryByText(/hidden lever/)).not.toBeInTheDocument()
  })

  it('never pairs a || inside code with a spoiler delimiter in the reply quote', () => {
    const msg: any = {
      id: 'r-code-spoiler',
      type: 'regular',
      content: 'noted',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
      reply: { id: 'm1', content: 'Pull `a || b` then ||the hidden lever||', sender_id: 'u2', is_deleted: false, type: 'regular' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} members={[{ user_id: 'u2', character_name: 'GM' }]} />)
    expect(screen.getByText('Pull a || b then (spoiler)')).toBeInTheDocument()
    expect(screen.queryByText(/hidden lever/)).not.toBeInTheDocument()
  })

  it('renders single newlines as line breaks in regular messages', () => {
    const msg: any = {
      id: 'm-br',
      type: 'regular',
      content: 'Kind Regards,\nAlvaro',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(container.querySelector('br')).not.toBeNull()
  })

  it('wraps long words in regular message content to avoid horizontal scroll', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'A very long url https://example.com/' + 'x'.repeat(200),
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const prose = container.querySelector('.prose')
    expect(prose?.className).toContain('break-words')
  })

  it('wraps long words in scene message content to avoid horizontal scroll', () => {
    const msg: any = {
      id: 's1',
      type: 'scene',
      content: 'A very long url https://example.com/' + 'x'.repeat(200),
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const prose = container.querySelector('.prose')
    expect(prose?.className).toContain('break-words')
  })

  it('handles ability checks and sends dice roll', async () => {
    const mockOnRollDice = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a STR Check',
      sender: { display_name: 'GM' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)

    const checkBtn = await screen.findByRole('button', { name: 'STR Check' })
    fireEvent.click(checkBtn)
    // Sheet opens with modifier pre-filled to 0; user types +3 and rolls.
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))

    expect(mockOnRollDice).toHaveBeenCalledWith('1d20+3', 'm1', undefined, undefined)
  })

  it('handles ability checks with negative modifiers', async () => {
    const mockOnRollDice = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a DEX Check',
      sender: { display_name: 'GM' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)

    fireEvent.click(screen.getByRole('button', { name: 'DEX Check' }))
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20-2', 'm1', undefined, undefined)
  })

  it('handles ability checks with zero modifiers', async () => {
    const mockOnRollDice = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a STR Check',
      sender: { display_name: 'GM' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    
    fireEvent.click(await screen.findByRole('button', { name: 'STR Check' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1', undefined, undefined)
  })

  it('treats non-numeric modifier input as 0', async () => {
    const mockOnRollDice = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a STR Check',
      sender: { display_name: 'GM' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)

    fireEvent.click(await screen.findByRole('button', { name: 'STR Check' }))
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1', undefined, undefined)
  })

  it('does not roll when the check sheet is cancelled', async () => {
    const mockOnRollDice = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a STR Check',
      sender: { display_name: 'GM' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)

    fireEvent.click(await screen.findByRole('button', { name: 'STR Check' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(mockOnRollDice).not.toHaveBeenCalled()
  })

  it('passes the source message id when rolling an inline dice notation', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Roll 1d20 now',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1')
  })

  describe('inline dice modifier sheet (#795)', () => {
    const renderDice = (content: string, mockOnRollDice = vi.fn()) => {
      const msg: any = {
        id: 'm1',
        type: 'regular',
        content,
        created_at: new Date().toISOString(),
        sender_id: 'u1'
      }
      render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
      return mockOnRollDice
    }

    it('adds the positive modifier the player types', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '3' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20+3', 'm1')
    })

    it('adds a negative modifier', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '-2' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20-2', 'm1')
    })

    it('preloads the modifier already written in the notation', async () => {
      const mockOnRollDice = renderDice('Roll 1d20+3 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20+3' }))
      expect((screen.getByLabelText('Modifier') as HTMLInputElement).value).toBe('3')
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20+3', 'm1')
    })

    it('replaces the notation modifier instead of stacking on it', async () => {
      const mockOnRollDice = renderDice('Roll 1d20+3 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20+3' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '5' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20+5', 'm1')
    })

    it('drops the modifier when it is set back to zero', async () => {
      const mockOnRollDice = renderDice('Roll 1d20+3 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20+3' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '0' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1')
    })

    it('does not roll when the modifier sheet is cancelled', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(mockOnRollDice).not.toHaveBeenCalled()
      expect(screen.queryByLabelText('Modifier')).not.toBeInTheDocument()
    })

    it('rejects malformed modifier text as it is typed', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      const input = screen.getByLabelText('Modifier') as HTMLInputElement
      fireEvent.change(input, { target: { value: '1e3' } })
      expect(input.value).toBe('0')
      fireEvent.change(input, { target: { value: 'abc' } })
      expect(input.value).toBe('0')
      fireEvent.change(input, { target: { value: '--5' } })
      expect(input.value).toBe('0')
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1')
    })

    it('accepts a four-digit modifier', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '9999' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20+9999', 'm1')
    })

    it('rejects a fifth digit instead of rolling a clamped value', async () => {
      const mockOnRollDice = renderDice('Roll 1d20 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20' }))
      const input = screen.getByLabelText('Modifier') as HTMLInputElement
      fireEvent.change(input, { target: { value: '10000' } })
      expect(input.value).toBe('0')
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1')
    })

    it('treats an emptied field as no modifier', async () => {
      const mockOnRollDice = renderDice('Roll 1d20+3 now')
      fireEvent.click(await screen.findByRole('button', { name: '1d20+3' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('1d20', 'm1')
    })

    it('rolls pool notation immediately without the modifier sheet', async () => {
      const mockOnRollDice = renderDice('Roll 5d6>=4 now')
      fireEvent.click(await screen.findByRole('button', { name: '5d6>=4' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('5d6>=4', 'm1')
      expect(screen.queryByLabelText('Modifier')).not.toBeInTheDocument()
    })

    it('keeps chained groups intact when changing the modifier', async () => {
      const mockOnRollDice = renderDice('Roll 2d8+1d6+2 now')
      fireEvent.click(await screen.findByRole('button', { name: '2d8+1d6+2' }))
      fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '3' } })
      fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
      expect(mockOnRollDice).toHaveBeenCalledWith('2d8+1d6+3', 'm1')
    })
  })

  it('ignores clicks on dice links with invalid notation', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: '[x](dice:notadice!)',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: 'x' }))
    expect(mockOnRollDice).not.toHaveBeenCalled()
  })

  it('rolls success-pool notation from a chat chip (decode the markdown href, #623)', async () => {
    // react-markdown percent-encodes `>` in the link destination
    // (dice:5d6%3E=4); without decoding the click-site gate rejects it.
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Roll 5d6>=4 now',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: '5d6>=4' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('5d6>=4', 'm1')
  })

  it('rolls a sorted pool from a chat chip (#623)', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Roll 5d6ps now',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: '5d6ps' }))
    expect(mockOnRollDice).toHaveBeenCalledWith('5d6ps', 'm1')
  })

  it('never throws on a malformed percent escape in a dice href (#623)', async () => {
    const mockOnRollDice = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: '[x](dice:%)',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRollDice} />)
    fireEvent.click(await screen.findByRole('button', { name: 'x' }))
    expect(mockOnRollDice).not.toHaveBeenCalled()
  })

  it('renders inline dice chips at the message text scale (#541)', async () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Roll 1d20+3 to hit',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={vi.fn()} />)
    const chip = await screen.findByRole('button', { name: '1d20+3' })
    // Guard the guard: a missing chip must fail here, not pass vacuously.
    expect(chip).toBeInTheDocument()
    // Chips share the body scale literally (DAMP): an accidental retune of
    // the shared constant must fail here, same as the body-scale tests.
    expect(chip.className).toContain('text-[1.0625rem]')
    expect(chip.className).not.toContain('text-xs')
    expect(chip.className).toContain('leading-none')
    const icon = chip.querySelector('svg')
    expect(icon?.getAttribute('class')).toContain('w-4 h-4')
    // The chip lives inside the same scaled body as the surrounding text.
    const prose = container.querySelector('.prose')
    expect(prose?.className).toContain('text-[1.0625rem]')
  })

  it('renders check chips at the message text scale and keeps them clickable (#541)', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Make a [STR Check](check:STR)',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={vi.fn()} gameSystem="shadowdark" members={[{ user_id: 'u1', character_name: 'Hero', attributes: { STR: 2 } }]} />)
    const chip = screen.getByRole('button', { name: 'STR Check' })
    expect(chip).toBeInTheDocument()
    expect(chip.className).toContain('text-[1.0625rem]')
    expect(chip.className).not.toContain('text-xs')
    const icon = chip.querySelector('svg')
    expect(icon?.getAttribute('class')).toContain('w-4 h-4')
    // The resize must not detach the click wiring: the sheet still opens.
    fireEvent.click(chip)
    expect(screen.getByRole('button', { name: 'Roll' })).toBeInTheDocument()
  })

  it('allows editing if author and within 15 min', async () => {
    const mockOnEdit = vi.fn().mockResolvedValue(undefined)
    const msg: any = { 
      id: 'm1',
      type: 'regular', 
      content: 'Oops',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    
    // We can't directly get the SVG button by text, so we can mock its behavior or use container query
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={mockOnEdit} onDelete={vi.fn()} />)
    
    // Find edit button (first button is edit, second is delete)
    const buttons = container.querySelectorAll('button')
    fireEvent.click(buttons[0])
    
    const textarea = screen.getByDisplayValue('Oops')
    fireEvent.change(textarea, { target: { value: 'Fixed' } })
    fireEvent.click(screen.getByText('Save'))
    
    await waitFor(() => {
      expect(mockOnEdit).toHaveBeenCalledWith('m1', 'Fixed')
    })
  })

  it('allows delete if GM', async () => {
    const mockOnDelete = vi.fn()

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Bad message',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }

    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={vi.fn()} onDelete={mockOnDelete} />)

    fireEvent.click(screen.getByLabelText('Delete'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(mockOnDelete).toHaveBeenCalledWith('m1'))
  })

  it('handles edit error gracefully', async () => {
    const mockOnEdit = vi.fn().mockRejectedValue(new Error('Edit failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    
    const msg: any = { 
      id: 'm1',
      type: 'regular', 
      content: 'Oops',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={mockOnEdit} onDelete={vi.fn()} />)
    
    fireEvent.click(container.querySelectorAll('button')[0]) // Edit
    
    const textarea = screen.getByDisplayValue('Oops')
    fireEvent.change(textarea, { target: { value: 'Fixed' } })
    fireEvent.click(screen.getByText('Save'))
    
    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(screen.getByText('Failed to edit message.')).toBeInTheDocument()
    })
  })

  it('handles delete error gracefully', async () => {
    const mockOnDelete = vi.fn().mockRejectedValue(new Error('Delete failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'Bad',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }

    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={mockOnDelete} />)

    fireEvent.click(screen.getByLabelText('Delete'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalled()
      expect(screen.getByText('Failed to delete message.')).toBeInTheDocument()
    })
  })

  it('renders deleted message correctly', () => {
    const msg: any = { 
      id: 'm1',
      type: 'regular', 
      content: 'Bad',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
      is_deleted: true
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('This message was deleted.')).toBeInTheDocument()
    expect(container.querySelectorAll('button').length).toBe(0) // No edit/delete buttons
  })

  it('renders whisper message correctly', () => {
    const msg: any = { 
      id: 'm1',
      type: 'regular', 
      content: 'Secret',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
      whisper_to: 'u2',
      whisper_target: { display_name: 'Target' }
    }
    render(<MessageItem message={msg} currentUserId="u2" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('Secret')).toBeInTheDocument()
    expect(screen.getByText('Whisper to You')).toBeInTheDocument()

    // Render from sender's perspective where whisper_to != currentUserId
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getAllByText('Whisper to Target')[0]).toBeInTheDocument()
  })

  it('cancels edit mode', () => {
    const msg: any = { 
      id: 'm1',
      type: 'regular', 
      content: 'Oops',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(container.querySelectorAll('button')[0]) // Edit
    fireEvent.click(screen.getByText('Cancel'))
    expect(screen.queryByText('Save')).not.toBeInTheDocument()
  })

  it('renders img correctly with secure attributes', () => {
    const msg: any = { 
      type: 'regular', 
      content: '![Alt text](https://example.com/test.png)',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    
    const img = screen.getByRole('img', { name: 'Alt text' })
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('src', 'https://example.com/test.png')
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('does not leak react-markdown renderer props onto the img element', () => {
    const msg: any = {
      type: 'regular',
      content: '![Alt text](https://example.com/test.png)',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)

    const img = screen.getByRole('img', { name: 'Alt text' })
    // react-markdown hands renderers a `node` prop; the img renderer must not
    // spread it onto the DOM (the `a` renderer already pulls it off).
    expect(img).not.toHaveAttribute('node')
    expect(container.querySelector('img[node]')).toBeNull()
  })

  it('sanitizes insecure URLs', () => {
    const msg: any = {
      type: 'regular',
      content: '[Bad Link](javascript:alert(1)) and ![Bad Image](javascript:alert(2))',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    
    const link = screen.getByText('Bad Link')
    expect(link).toHaveAttribute('href', '')
    
    // A sanitized (non-http) image src renders nothing rather than a broken
    // or dangerous <img>.
    expect(screen.queryByRole('img', { name: 'Bad Image' })).not.toBeInTheDocument()
  })

  it('renders check correctly for Shadowdark missing modifier', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[DEX Check](check:DEX)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: {}}]} onEditCharacter={vi.fn()} />)
    fireEvent.click(screen.getByText('DEX Check'))
    // Missing modifier opens the sheet pre-filled to 0 and shows the
    // character-sheet link.
    expect(screen.getByText('Set it in your character sheet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    // Warning stays out of the notation (which the parser must accept) and is
    // passed as a separate third argument.
    expect(mockOnRoll).toHaveBeenCalledWith('1d20', 'm1', expect.stringContaining('Missing DEX modifier'), undefined)
  })

  it('renders check correctly for Shadowdark with modifier', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[STR Check](check:STR)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { STR: 4 }}]} />)
    fireEvent.click(screen.getByText('STR Check'))
    // Sheet pre-fills the modifier from the member profile.
    expect(screen.getByLabelText('Modifier')).toHaveValue('4')
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('1d20+4', 'm1', undefined, undefined)
  })

  it('clamps Shadowdark check modifier above 4 to 4', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[STR Check](check:STR)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { STR: 7 }}]} />)
    fireEvent.click(screen.getByText('STR Check'))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('1d20+4', 'm1', undefined, undefined)
  })

  it('clamps Shadowdark check modifier below -4 to -4', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[STR Check](check:STR)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { STR: -6 }}]} />)
    fireEvent.click(screen.getByText('STR Check'))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('1d20-4', 'm1', undefined, undefined)
  })

  it('passes the called-out DC to onRollDice for DC checks', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: 'Make a DC 12 DEX Check', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { DEX: 2 }}]} />)
    expect(screen.getByText('DEX Check (DC 12)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'DEX Check (DC 12)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('1d20+2', 'm1', undefined, 12)
  })

  it('rolls 2d20kh1 when a check carries advantage', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: 'Make an INT Check with advantage', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: {}}]} />)
    expect(screen.getByText('INT Check with advantage')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'INT Check with advantage' }))
    fireEvent.change(screen.getByLabelText('Modifier'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('2d20kh1+1', 'm1', expect.stringContaining('Missing INT modifier'), undefined)
  })

  it('rolls 2d20kl1 and forwards the DC when a DC check carries disadvantage', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: 'Make a DC 12 DEX Check with disadvantage', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { DEX: 2 }}]} />)
    expect(screen.getByText('DEX Check (DC 12) with disadvantage')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'DEX Check (DC 12) with disadvantage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('2d20kl1+2', 'm1', undefined, 12)
  })

  it('switches to advantage from the check sheet and rolls 2d20kh1', async () => {
    const mockOnRoll = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[STR Check](check:STR)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: { STR: 2 }}]} />)
    fireEvent.click(screen.getByText('STR Check'))
    fireEvent.click(screen.getByRole('button', { name: 'Adv' }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(mockOnRoll).toHaveBeenCalledWith('2d20kh1+2', 'm1', undefined, undefined)
  })

  it('deep-links the missing-modifier state to Edit Character', async () => {
    const mockOnRoll = vi.fn()
    const mockOnEditCharacter = vi.fn()
    const msg = { id: 'm1', type: 'scene', content: '[DEX Check](check:DEX)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={mockOnRoll} gameSystem="shadowdark" members={[{user_id: 'u1', character_name: 'test', attributes: {}}]} onEditCharacter={mockOnEditCharacter} />)
    fireEvent.click(screen.getByText('DEX Check'))
    fireEvent.click(screen.getByText('Set it in your character sheet'))
    expect(mockOnEditCharacter).toHaveBeenCalled()
    expect(mockOnRoll).not.toHaveBeenCalled()
    // Sheet closes after deep-linking.
    expect(screen.queryByRole('button', { name: 'Roll' })).not.toBeInTheDocument()
  })

  it('renders a successful check result in green with a Success badge', () => {
    const msg: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20+2: **18**\n\n**Success** (DC 12)',
      sender: { display_name: 'Hero' },
      roll_dc: 12,
      roll_success: true
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    // Card hook tracks the mobile width-cap token: `sm:max-w-lg` does not
    // match an unescaped `.max-w-lg` selector, so select `.max-w-none`.
    const card = container.querySelector('.max-w-none')
    expect(card?.className).toContain('bg-green-50')
    const badge = container.querySelector('span.bg-green-100')
    expect(badge).not.toBeNull()
    expect(badge?.textContent).toBe('Success')
    const dcBadge = container.querySelector('span.bg-amber-100')
    expect(dcBadge).not.toBeNull()
    expect(dcBadge?.textContent).toBe('DC 12')
  })

  it('renders a failed check result in red with a Failure badge', () => {
    const msg: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20+2: **10**\n\n**Failure** (DC 12)',
      sender: { display_name: 'Hero' },
      roll_dc: 12,
      roll_success: false
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const card = container.querySelector('.max-w-none')
    expect(card?.className).toContain('bg-red-50')
    const badge = container.querySelector('span.bg-red-100')
    expect(badge).not.toBeNull()
    expect(badge?.textContent).toBe('Failure')
  })

  it('keeps the default indigo styling when no DC was attached', () => {
    const msg: any = {
      type: 'dice_roll',
      content: 'Rolled 1d20+2: **18**',
      sender: { display_name: 'Hero' }
    }
    const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const card = container.querySelector('.max-w-none')
    expect(card?.className).toContain('bg-primary-50')
    expect(container.querySelector('span.bg-green-100, span.bg-red-100')).toBeNull()
  })

  it('renders mention chips for user: links', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: '[@Hero](user:u1) is here',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('@Hero')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    // Mention chips match the message text scale (#541).
    const chip = screen.getByText('@Hero')
    expect(chip.className).toContain('text-[1.0625rem]')
    expect(chip.className).not.toContain('text-xs')
  })

  it('keeps mention chips sans-serif inside serif narrative text', () => {
    const msg: any = {
      id: 'm1',
      type: 'scene',
      content: '[@Hero](user:u1) is here',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    const chip = screen.getByText('@Hero')
    expect(chip.className).toContain('font-sans')
    expect(chip.className).not.toContain('font-serif')
    // Scene mentions match the message text scale too (#541).
    expect(chip.className).toContain('text-[1.0625rem]')
    expect(chip.className).not.toContain('text-xs')
  })

  it('renders reply block and jumps to parent on click', () => {
    const mockOnJump = vi.fn()
    const msg: any = {
      id: 'm2',
      type: 'regular',
      content: 'my reply',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      reply: { id: 'm1', content: 'original text', sender_id: 'u1', is_deleted: false, type: 'regular' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onJumpToMessage={mockOnJump} members={[{ user_id: 'u1', character_name: 'Hero' }]} />)
    expect(screen.getByText('Replying to Hero')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Replying to Hero'))
    expect(mockOnJump).toHaveBeenCalledWith('m1')
  })

  it('renders deleted parent reply as deleted placeholder', () => {
    const msg: any = {
      id: 'm2',
      type: 'regular',
      content: 'my reply',
      created_at: new Date().toISOString(),
      sender_id: 'u2',
      reply: { id: 'm1', content: 'gone', sender_id: 'u1', is_deleted: true, type: 'regular' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('This message was deleted.')).toBeInTheDocument()
  })

  it('lists who reacted on chip tap without toggling the reaction', () => {
    const mockOnToggle = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        members={[{ user_id: 'u1', character_name: 'Aria' }, { user_id: 'u2', character_name: 'Bard' }]}
        reactions={[{ emoji: '👍', count: 2, hasReacted: true, userIds: ['u1', 'u2'] }]}
        onToggleReaction={mockOnToggle}
      />
    )
    expect(screen.queryByRole('group', { name: /People who reacted/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Reaction 👍, 2/ }))
    const popover = screen.getByRole('group', { name: /People who reacted 👍/ })
    expect(within(popover).getByText('Aria')).toBeInTheDocument()
    expect(within(popover).getByText('Bard')).toBeInTheDocument()
    // Reacting is menu-only now (#510): tapping the chip never toggles.
    expect(mockOnToggle).not.toHaveBeenCalled()
  })

  it('closes the who-reacted popover on a second chip tap', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(
      <MessageItem
        message={msg}
        currentUserId="u2"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        reactions={[{ emoji: '👍', count: 1, hasReacted: false, userIds: ['u1'] }]}
        onToggleReaction={vi.fn()}
      />
    )
    const chip = screen.getByRole('button', { name: /Reaction 👍, 1/ })
    fireEvent.click(chip)
    expect(screen.getByRole('group', { name: /People who reacted 👍/ })).toBeInTheDocument()
    fireEvent.click(chip)
    expect(screen.queryByRole('group', { name: /People who reacted 👍/ })).not.toBeInTheDocument()
  })

  it('labels a reactor with no channel member row as Someone', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(
      <MessageItem
        message={msg}
        currentUserId="u3"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        reactions={[{ emoji: '🔥', count: 1, hasReacted: false, userIds: ['ghost'] }]}
        onToggleReaction={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Reaction 🔥, 1/ }))
    const popover = screen.getByRole('group', { name: /People who reacted 🔥/ })
    expect(within(popover).getByText('Someone')).toBeInTheDocument()
  })

  it('opens emoji picker and adds reaction', () => {
    const mockOnToggle = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={mockOnToggle} />)
    fireEvent.click(screen.getByLabelText('Reactions'))
    fireEvent.click(screen.getByText('👍'))
    expect(mockOnToggle).toHaveBeenCalledWith('m1', '👍')
  })

  it('calls onReply when reply button clicked', () => {
    const mockOnReply = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={mockOnReply} />)
    fireEvent.click(screen.getByLabelText('Reply'))
    expect(mockOnReply).toHaveBeenCalledWith(msg)
  })

  it('does not offer an X-Card message action', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByLabelText('X-Card')).not.toBeInTheDocument()
  })

  it('deletes via in-app confirmation, never window.confirm', () => {
    const mockOnDelete = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm')
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={mockOnDelete} />)
    fireEvent.click(screen.getByLabelText('Delete'))
    expect(confirmSpy).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))
    expect(mockOnDelete).toHaveBeenCalledWith('m1')
    confirmSpy.mockRestore()
  })

  it('cancels the delete confirmation without deleting', () => {
    const mockOnDelete = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={mockOnDelete} />)
    fireEvent.click(screen.getByLabelText('Delete'))
    const dialog = screen.getByRole('dialog', { name: 'Delete message?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(mockOnDelete).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Delete message?' })).not.toBeInTheDocument()
  })

  it('opens the mobile action sheet listing enabled actions for the message author', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} onToggleReaction={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Message actions'))
    const dialog = screen.getByRole('dialog', { name: 'Message actions' })
    const items = within(dialog).getAllByRole('button').map(b => b.textContent).filter(t => t)
    expect(items).toEqual(['Reply', 'Edit', 'Delete', 'Reactions'])
  })

  it('offers a Favorite action and toggles the message (#634)', () => {
    const onToggleFavorite = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={onToggleFavorite} />)
    fireEvent.click(screen.getByLabelText('Favorite'))
    expect(onToggleFavorite).toHaveBeenCalledWith('m1')
  })

  it('labels the action Unfavorite when the message is already a favorite (#634)', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={vi.fn()} isFavorite />)
    expect(screen.getByLabelText('Unfavorite')).toBeInTheDocument()
    expect(screen.queryByLabelText('Favorite')).not.toBeInTheDocument()
  })

  it('shows an amber star next to the timestamp when favorited (#629)', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    const { rerender } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={vi.fn()} isFavorite />)
    expect(screen.getByTestId('favorite-star')).toBeInTheDocument()

    rerender(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={vi.fn()} />)
    expect(screen.queryByTestId('favorite-star')).not.toBeInTheDocument()
  })

  it('does not offer Favorite on a system message (#634)', () => {
    const msg: any = {
      id: 's1',
      type: 'system',
      content: 'Channel created',
      created_at: new Date().toISOString(),
      sender_id: null
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={vi.fn()} />)
    expect(screen.queryByLabelText('Favorite')).not.toBeInTheDocument()
  })

  it('still offers Unfavorite on a deleted favorite so it can be removed (#634)', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1',
      is_deleted: true
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleFavorite={vi.fn()} isFavorite />)
    expect(screen.getByLabelText('Unfavorite')).toBeInTheDocument()
  })

  it('offers Favorite alongside Reactions on a dice roll (#634)', () => {
    const msg: any = {
      id: 'r1',
      type: 'dice_roll',
      content: 'Rolled 1d20: **15**',
      sender: { display_name: 'Hero' }
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={vi.fn()} onToggleFavorite={vi.fn()} />)
    expect(screen.getByLabelText('Favorite')).toBeInTheDocument()
    expect(screen.getByLabelText('Reactions')).toBeInTheDocument()
  })

  it('mobile action sheet lists Favorite in order for the author (#634)', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} onToggleReaction={vi.fn()} onToggleFavorite={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Message actions'))
    const dialog = screen.getByRole('dialog', { name: 'Message actions' })
    const items = within(dialog).getAllByRole('button').map(b => b.textContent).filter(t => t)
    expect(items).toEqual(['Reply', 'Favorite', 'Edit', 'Delete', 'Reactions'])
  })

  it('mobile action sheet lists only Reply for a non-author player', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Message actions'))
    const dialog = screen.getByRole('dialog', { name: 'Message actions' })
    const items = within(dialog).getAllByRole('button').map(b => b.textContent).filter(t => t)
    expect(items).toEqual(['Reply'])
  })

  it('mobile action sheet lists Reply and Delete for the GM', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u2'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={true} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    fireEvent.click(screen.getByLabelText('Message actions'))
    const dialog = screen.getByRole('dialog', { name: 'Message actions' })
    const items = within(dialog).getAllByRole('button').map(b => b.textContent).filter(t => t)
    expect(items).toEqual(['Reply', 'Delete'])
  })

  it('runs the chosen action from the mobile sheet', () => {
    const mockOnReply = vi.fn()
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={mockOnReply} />)
    fireEvent.click(screen.getByLabelText('Message actions'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Message actions' })).getByRole('button', { name: 'Reply' }))
    expect(mockOnReply).toHaveBeenCalledWith(msg)
    // Sheet closes after picking an action.
    expect(screen.queryByRole('dialog', { name: 'Message actions' })).not.toBeInTheDocument()
  })

  it('raises micro-target sizes on the desktop action icons', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onReply={vi.fn()} />)
    for (const label of ['Reply', 'Edit', 'Delete']) {
      const btn = screen.getByLabelText(label)
      // Literal touch-target requirement (UX audit): p-1.5 padding on a
      // w-5 h-5 icon — asserted literally so a sizing regression fails here.
      expect(btn.className).toContain('p-1.5')
      expect(btn.querySelector('svg')).toHaveClass('w-5', 'h-5')
    }
    // Desktop row is hidden on mobile; the ⋯ button is hidden on desktop.
    const wrapper = screen.getByLabelText('Reply').closest('.hidden') as HTMLElement | null
    expect(wrapper?.className).toContain('sm:flex')
    const menuBtn = screen.getByLabelText('Message actions')
    expect(menuBtn.className).toContain('sm:hidden')
  })

  it('raises the emoji picker trigger target size', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={vi.fn()} />)
    const trigger = screen.getByLabelText('Reactions')
    expect(trigger.className).toContain('p-1.5')
  })

  it('expands reaction chips to a 44px touch target', () => {
    const msg: any = {
      id: 'm1',
      type: 'regular',
      content: 'hi',
      created_at: new Date().toISOString(),
      sender_id: 'u1'
    }
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onToggleReaction={vi.fn()} reactions={[{ emoji: '👍', count: 2, hasReacted: true, userIds: ['u1'] }]} />)
    const chip = screen.getByRole('button', { name: /Reaction 👍, 2/ })
    // Literal touch-target requirement (UX-1): ~24px pill expanded to 44px
    // via invisible pseudo padding — asserted literally so a sizing
    // regression fails here.
    expect(chip.className).toContain("after:content-['']")
    expect(chip.className).toContain('after:-inset-y-3')
    // Horizontal 44px too (CodeRabbit): short emoji+count pills must not be
    // narrow targets — min-w-11 guarantees the width.
    expect(chip.className).toContain('min-w-11')
    // The 12px hit-expansion must land in whitespace, not claim taps on
    // interactive content above (inline dice buttons): the row wrapper needs
    // mt-3 (chip → relative chip wrapper → gap-1 row → mt-3 wrapper).
    expect(chip.parentElement?.className).toContain('relative')
    expect(chip.parentElement?.parentElement?.className).toContain('gap-1')
    expect(chip.parentElement?.parentElement?.parentElement?.className).toContain('mt-3')
  })

  it('expands CheckSheet buttons to 44px touch targets', () => {
    const msg = { id: 'm1', type: 'scene', content: '[STR Check](check:STR)', created_at: new Date().toISOString(), sender_id: 'u1' } as any
    render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} onRollDice={vi.fn()} gameSystem="shadowdark" members={[{ user_id: 'u1', character_name: 'test', attributes: { STR: 1 } }]} />)
    fireEvent.click(screen.getByText('STR Check'))
    // Literal touch-target requirement (UX-1): segments get invisible
    // pseudo padding, Roll/Cancel grow to py-3 (44px tall).
    for (const name of ['Normal', 'Adv', 'Dis']) {
      const segment = screen.getByRole('button', { name })
      expect(segment.className).toContain("after:content-['']")
      expect(segment.className).toContain('after:-inset-y-2.5')
    }
    expect(screen.getByRole('button', { name: 'Roll' }).className).toContain('py-3')
    expect(screen.getByRole('button', { name: 'Cancel' }).className).toContain('py-3')
  })

})

it('keeps timestamps readable on dark backgrounds (AA contrast)', () => {
  const msg: any = { type: 'regular', content: 'hi', created_at: new Date().toISOString(), sender_id: 'u1' }
  const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const timestamp = Array.from(container.querySelectorAll('span')).find(s => s.className.includes('text-xs') && s.className.includes('surface-500'))
  expect(timestamp).toBeDefined()
  // surface-500 (gray-500) is 3.11:1 on the dark NPC background — below AA;
  // surface-400 (gray-400) is 5.92:1
  expect(timestamp!.className).toContain('dark:text-surface-400')
})

it('styles NPC paragraphs with parchment ink so typography plugin cannot override them', () => {
  const msg: any = { type: 'npc', content: 'hello', created_at: new Date().toISOString(), sender_id: 'u1', npc_name: 'Vex' }
  const { container } = render(<MessageItem message={msg} currentUserId="u2" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const content = container.querySelector('.prose')!
  expect(content.className).toContain('prose-p:text-parchment-ink')
  expect(content.className).toContain('dark:prose-p:text-parchment-ink-dark')
  expect(content.className).toContain('font-serif')
})

it('renders scene-message prose from the shared proseParchment constant (P2-18)', () => {
  const msg: any = { id: 'sc1', type: 'scene', content: 'The hall falls silent', created_at: new Date().toISOString(), sender_id: 'u2' }
  const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const scene = container.querySelector('.prose')!
  // Literals below mirror src/features/chat/composerChip.ts on purpose (DAMP):
  // rewording the constant or inlining it back into the component fails here.
  expect(scene.className).toContain('max-w-2xl w-full text-center font-serif')
  expect(scene.className).toContain('prose-p:text-parchment-ink dark:prose-p:text-parchment-ink-dark')
  expect(scene.className).toContain('prose-headings:text-parchment-ink-strong dark:prose-headings:text-parchment-ink-strong-dark')
  expect(scene.className).toContain('prose-blockquote:border-parchment-border dark:prose-blockquote:border-parchment-border-dark')
  expect(scene.className).toContain('[&>p:last-child]:bg-parchment-shade dark:[&>p:last-child]:bg-parchment-shade-dark')
  expect(scene.className).toContain('dark:[&>p:last-child]:text-parchment-ink-strong-dark')
})

it('proseParchment constant keeps the extracted scene-prose classes (P2-18)', () => {
  // Import is literal on purpose: renaming the export must break this test.
  expect(proseParchment.startsWith('max-w-2xl w-full text-center font-serif text-parchment-ink')).toBe(true)
  expect(proseParchment).toContain('prose prose-chat dark:prose-invert prose-p:text-parchment-ink')
  expect(proseParchment).toContain('prose-ol:text-parchment-ink dark:prose-ol:text-parchment-ink-dark')
  expect(proseParchment).toContain('prose-ul:text-left prose-ol:text-left')
  expect(proseParchment).toContain('max-w-none break-words')
  expect(proseParchment).toContain('[&>p:last-child]:text-parchment-ink-strong dark:[&>p:last-child]:text-parchment-ink-strong-dark')
})

it('proseParchment is the base plus the closing-paragraph emphasis (#806)', () => {
  expect(proseParchmentBase.endsWith('max-w-none break-words')).toBe(true)
  expect(proseParchmentBase).not.toContain('[&>p:last-child]')
  expect(proseParchmentEmphasis.startsWith('[&>p:last-child]:bg-parchment-shade')).toBe(true)
  expect(proseParchmentEmphasis).toContain('[&>p:last-child]:font-bold [&>p:last-child]:italic')
  expect(proseParchment).toBe(`${proseParchmentBase} ${proseParchmentEmphasis}`)
})

it('drops the closing-paragraph styling when the GM turns the scene emphasis off (#806)', () => {
  const msg: any = {
    id: 'sc-plain', type: 'scene', content: 'The hall falls silent', created_at: new Date().toISOString(),
    sender_id: 'u2', emphasize_last_paragraph: false,
  }
  const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const scene = container.querySelector('.prose')!
  // Layout/prose classes stay; only the last-child emphasis goes away.
  expect(scene.className).toContain('max-w-2xl w-full text-center font-serif')
  expect(scene.className).toContain('prose-p:text-parchment-ink dark:prose-p:text-parchment-ink-dark')
  expect(scene.className).not.toContain('[&>p:last-child]')
})

it('keeps the closing-paragraph styling for scenes without the flag (#806)', () => {
  const msg: any = { id: 'sc-legacy', type: 'scene', content: 'An old scene', created_at: new Date().toISOString(), sender_id: 'u2' }
  const { container } = render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  expect(container.querySelector('.prose')!.className).toContain('[&>p:last-child]:bg-parchment-shade')
})

it('proseAmber constant keeps the extracted status-prose classes (P2-18)', () => {
  // Import is literal on purpose: renaming the export must break this test.
  expect(proseAmber.startsWith('prose prose-sm prose-chat max-w-none dark:prose-invert text-amber-900')).toBe(true)
  expect(proseAmber).toContain('prose-p:text-amber-900 dark:prose-p:text-amber-200')
  expect(proseAmber).toContain('prose-a:text-amber-700 dark:prose-a:text-amber-300')
  expect(proseAmber).toContain('prose-blockquote:border-amber-300 dark:prose-blockquote:border-amber-700')
  expect(proseAmber).toContain('prose-ol:text-amber-900 dark:prose-ol:text-amber-200')
})

it('applies the chat heading scale to regular and dice bodies (20260923 plan)', () => {
  const regular: any = { id: 'm1', type: 'regular', content: 'A paragraph', created_at: new Date().toISOString(), sender_id: 'u1' }
  const { container: regularContainer } = render(<MessageItem message={regular} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  expect(regularContainer.querySelector('.prose-chat')).not.toBeNull()

  const dice: any = { id: 'd1', type: 'dice_roll', content: 'Rolled 1d20: **15**', sender: { display_name: 'Hero' } }
  const { container: diceContainer } = render(<MessageItem message={dice} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const diceProse = diceContainer.querySelector('.prose-chat')
  expect(diceProse).not.toBeNull()
  expect(diceProse?.className).toContain('dark:prose-invert')
})

it('scrolls highlighted messages into view instantly under prefers-reduced-motion (UX-6)', () => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as any
  const msg: any = { id: 'h1', content: 'Look here', created_at: new Date().toISOString(), sender_id: 'u2' }
  render(<MessageItem message={msg} currentUserId="u1" isGM={false} isHighlighted onEdit={vi.fn()} onDelete={vi.fn()} />)
  expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' })
})

it('smooth-scrolls highlighted messages into view when motion is allowed (UX-6)', () => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as any
  const msg: any = { id: 'h1', content: 'Look here', created_at: new Date().toISOString(), sender_id: 'u2' }
  render(<MessageItem message={msg} currentUserId="u1" isGM={false} isHighlighted onEdit={vi.fn()} onDelete={vi.fn()} />)
  expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
})

it('opens the fullscreen image viewer when a message image is clicked', () => {
  const msg: any = {
    id: 'm-img',
    type: 'regular',
    content: '![sunset](https://example.com/sunset.png)',
    created_at: new Date().toISOString(),
    sender_id: 'u1',
  }
  render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const trigger = screen.getByRole('button', { name: 'View sunset fullscreen' })
  expect(trigger).toHaveClass('cursor-zoom-in')
  fireEvent.click(trigger)
  expect(screen.getByRole('dialog', { name: 'sunset' })).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('Close'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  // Closing returns to the message list intact.
  expect(screen.getByRole('button', { name: 'View sunset fullscreen' })).toBeInTheDocument()
})

it('keeps the secure image attributes on inline message images', () => {
  const msg: any = {
    id: 'm-img2',
    type: 'regular',
    content: '![sunset](https://example.com/sunset.png)',
    created_at: new Date().toISOString(),
    sender_id: 'u1',
  }
  render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  const img = screen.getByAltText('sunset')
  expect(img).toHaveAttribute('loading', 'lazy')
  expect(img).toHaveAttribute('referrerPolicy', 'no-referrer')
})

it('opens the image viewer from scene message images too', () => {
  const msg: any = {
    id: 'm-scene',
    type: 'scene',
    content: '![battlemap](https://example.com/battlemap.png)',
    created_at: new Date().toISOString(),
    sender_id: 'gm1',
  }
  render(<MessageItem message={msg} currentUserId="u1" isGM={false} onEdit={vi.fn()} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'View battlemap fullscreen' }))
  expect(screen.getByRole('dialog', { name: 'battlemap' })).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('Close'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

describe('MessageItem report action (#467)', () => {
  const baseMsg = {
    id: 'm1',
    type: 'regular',
    content: 'I sell cursed dice',
    created_at: new Date().toISOString(),
    sender_id: 'u2',
    channel_id: 'c1',
  }
  const renderMsg = (msg: any, props: any = {}) =>
    render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onReport={vi.fn().mockResolvedValue(undefined)}
        {...props}
      />,
    )

  const acceptReport = () =>
    fireEvent.click(screen.getByRole('checkbox', { name: /I understand this report goes to the server admin/ }))

  it('shows the Report action on another player’s regular message', () => {
    renderMsg({ ...baseMsg })
    expect(screen.getByLabelText('Report')).toBeInTheDocument()
  })

  it('shows the Report action on another player’s scene message', () => {
    renderMsg({ ...baseMsg, type: 'scene', content: 'Scene from the GM' })
    expect(screen.getByLabelText('Report')).toBeInTheDocument()
  })

  it('hides the Report action on the viewer’s own message', () => {
    renderMsg({ ...baseMsg, sender_id: 'u1' })
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('hides the Report action on system messages', () => {
    renderMsg({ ...baseMsg, type: 'system' })
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('hides the Report action on pending messages', () => {
    renderMsg({ ...baseMsg, pending: true })
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('hides the Report action on NPC messages (no sender_id)', () => {
    renderMsg({ ...baseMsg, type: 'npc', sender_id: null, npc_name: 'Goblin King' })
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('hides the Report action when no onReport handler is given', () => {
    renderMsg({ ...baseMsg }, { onReport: undefined })
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('offers Mark as unread on another player’s message (#806)', () => {
    const onMarkUnread = vi.fn()
    renderMsg({ ...baseMsg }, { onMarkUnread })
    fireEvent.click(screen.getByLabelText('Mark as unread'))
    expect(onMarkUnread).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
  })

  it('hides Mark as unread on the viewer’s own message (#806)', () => {
    renderMsg({ ...baseMsg, sender_id: 'u1' }, { onMarkUnread: vi.fn() })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
  })

  it('hides Mark as unread on deleted, pending, system and NPC messages (#806)', () => {
    const onMarkUnread = vi.fn()
    const { unmount } = renderMsg({ ...baseMsg, is_deleted: true }, { onMarkUnread })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
    unmount()

    const pending = renderMsg({ ...baseMsg, pending: true }, { onMarkUnread })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
    pending.unmount()

    const system = renderMsg({ ...baseMsg, type: 'system' }, { onMarkUnread })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
    system.unmount()

    // NPC posts carry no sender, so there is nobody to hold unread.
    renderMsg({ ...baseMsg, type: 'npc', sender_id: null, npc_name: 'Goblin King' }, { onMarkUnread })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
  })

  it('hides Mark as unread when no handler is given (#806)', () => {
    renderMsg({ ...baseMsg })
    expect(screen.queryByLabelText('Mark as unread')).not.toBeInTheDocument()
  })

  it('opens the report sheet with title, label and 1000-char cap', () => {
    renderMsg({ ...baseMsg })
    fireEvent.click(screen.getByLabelText('Report'))
    expect(screen.getByRole('dialog', { name: 'Report this message' })).toBeInTheDocument()
    expect(screen.getByText('Why are you reporting this message?')).toBeInTheDocument()
    const input = screen.getByLabelText('Why are you reporting this message?')
    expect(input).toHaveAttribute('maxLength', '1000')
  })

  it('rejects an empty reason without calling onReport', () => {
    const onReport = vi.fn().mockResolvedValue(undefined)
    renderMsg({ ...baseMsg }, { onReport })
    fireEvent.click(screen.getByLabelText('Report'))
    // Submit stays disabled until the reason and the consent box are both set.
    expect(screen.getByRole('button', { name: 'Submit report' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(onReport).not.toHaveBeenCalled()
    // Sheet stays open so the user can fill the reason in.
    expect(screen.getByRole('dialog', { name: 'Report this message' })).toBeInTheDocument()
  })

  it('tells the reporter who reads the report and what it can lead to (#789)', () => {
    renderMsg({ ...baseMsg })
    fireEvent.click(screen.getByLabelText('Report'))

    expect(
      screen.getByText(/Accounts that break the Acceptable Use Policy can be suspended or terminated/),
    ).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /can lead to an account being suspended/ })).not.toBeChecked()
    // The listing promise must never leak into the message flow.
    expect(screen.queryByText(/listing can be taken down/i)).not.toBeInTheDocument()
  })

  it('tells a GM that reporting does not remove the player from the game', () => {
    renderMsg({ ...baseMsg }, { isGM: true })
    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.click(screen.getByRole('button', { name: 'Learn more' }))

    expect(
      screen.getByText(/Reporting does not remove the player from this game\. To remove them, use Kick Player or Block Player in the member list\./),
    ).toBeInTheDocument()
  })

  it('hides the Kick/Block guidance from players', () => {
    renderMsg({ ...baseMsg }, { isGM: false })
    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.click(screen.getByRole('button', { name: 'Learn more' }))

    expect(screen.queryByText(/use Kick Player or Block Player in the member list/)).not.toBeInTheDocument()
  })

  it('never ticks the consent box when Learn more is pressed', () => {
    renderMsg({ ...baseMsg })
    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.click(screen.getByRole('button', { name: 'Learn more' }))

    expect(screen.getByRole('checkbox', { name: /I understand this report goes to the server admin/ })).not.toBeChecked()
  })

  it('submits the report with the typed reason and closes the sheet', async () => {
    const onReport = vi.fn().mockResolvedValue(undefined)
    const msg = { ...baseMsg }
    renderMsg(msg, { onReport })
    fireEvent.click(screen.getByLabelText('Report'))
    const input = screen.getByLabelText('Why are you reporting this message?')
    fireEvent.change(input, { target: { value: '  harassment in chat  ' } })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await waitFor(() => expect(onReport).toHaveBeenCalledWith(msg, 'harassment in chat'))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Report this message' })).not.toBeInTheDocument(),
    )
  })

  it('keeps the sheet open when the report submission fails', async () => {
    const onReport = vi.fn().mockRejectedValue(new Error('insert failed'))
    renderMsg({ ...baseMsg }, { onReport })
    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.change(screen.getByLabelText('Why are you reporting this message?'), {
      target: { value: 'spam' },
    })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await waitFor(() => expect(onReport).toHaveBeenCalled())
    expect(screen.getByRole('dialog', { name: 'Report this message' })).toBeInTheDocument()
    // The typed reason survives the failure so the reporter can retry.
    expect(screen.getByLabelText('Why are you reporting this message?')).toHaveValue('spam')
  })

  // Post-then-delete abuse: a deleted message can still be reported, and the
  // deleted marker exposes ONLY the Report action (no Reply/Reactions).
  it('shows a report-only action row on a deleted message from another player', () => {
    renderMsg({ ...baseMsg, is_deleted: true })
    expect(screen.getByLabelText('Report')).toBeInTheDocument()
    expect(screen.queryByLabelText('Reply')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Reactions')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Edit')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
  })

  it('submits a report for a deleted message end to end', async () => {
    const onReport = vi.fn().mockResolvedValue(undefined)
    const msg = { ...baseMsg, is_deleted: true }
    renderMsg(msg, { onReport })
    fireEvent.click(screen.getByLabelText('Report'))
    fireEvent.change(screen.getByLabelText('Why are you reporting this message?'), {
      target: { value: 'posted harassment then deleted it' },
    })
    acceptReport()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await waitFor(() => expect(onReport).toHaveBeenCalledWith(msg, 'posted harassment then deleted it'))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Report this message' })).not.toBeInTheDocument(),
    )
  })
})

describe('MessageItem dice-roll reactions (#524)', () => {
  const roll = (overrides: any = {}) => ({
    id: 'r1',
    type: 'dice_roll',
    content: 'Rolled 1d20: **15**',
    created_at: new Date().toISOString(),
    sender_id: 'u2',
    sender: { display_name: 'Hero' },
    ...overrides,
  })
  const renderRoll = (msg: any, props: any = {}) =>
    render(
      <MessageItem
        message={msg}
        currentUserId="u1"
        isGM={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        {...props}
      />,
    )

  it('shows existing reaction chips beneath a roll', () => {
    renderRoll(roll(), {
      onToggleReaction: vi.fn(),
      reactions: [{ emoji: '👍', count: 2, hasReacted: true, userIds: ['u1', 'u2'] }],
    })
    expect(screen.getByRole('button', { name: /Reaction 👍, 2/ })).toBeInTheDocument()
  })

  it('opens the emoji picker from a roll and toggles the chosen emoji', () => {
    const mockOnToggle = vi.fn()
    renderRoll(roll(), { onToggleReaction: mockOnToggle })
    fireEvent.click(screen.getByLabelText('Reactions'))
    fireEvent.click(screen.getByText('👍'))
    expect(mockOnToggle).toHaveBeenCalledWith('r1', '👍')
  })

  it('offers only Reactions in a roll mobile action sheet', () => {
    renderRoll(roll(), { onReply: vi.fn(), onReport: vi.fn().mockResolvedValue(undefined), onToggleReaction: vi.fn() })
    fireEvent.click(screen.getByLabelText('Message actions'))
    const dialog = screen.getByRole('dialog', { name: 'Message actions' })
    const items = within(dialog).getAllByRole('button').map(b => b.textContent).filter(t => t)
    expect(items).toEqual(['Reactions'])
  })

  it('withholds reply, edit, delete, and report from rolls even for a GM', () => {
    renderRoll(roll(), {
      isGM: true,
      onReply: vi.fn(),
      onReport: vi.fn().mockResolvedValue(undefined),
      onToggleReaction: vi.fn(),
    })
    expect(screen.getByLabelText('Reactions')).toBeInTheDocument()
    expect(screen.queryByLabelText('Reply')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Edit')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Delete')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Report')).not.toBeInTheDocument()
  })

  it('hides roll reactions when no handler, pending, or deleted', () => {
    const { unmount } = renderRoll(roll())
    expect(screen.queryByLabelText('Reactions')).not.toBeInTheDocument()
    unmount()

    const pending = renderRoll(roll({ pending: true }), { onToggleReaction: vi.fn() })
    expect(screen.queryByLabelText('Reactions')).not.toBeInTheDocument()
    pending.unmount()

    renderRoll(roll({ is_deleted: true }), { onToggleReaction: vi.fn() })
    expect(screen.queryByLabelText('Reactions')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reaction / })).not.toBeInTheDocument()
  })
})
