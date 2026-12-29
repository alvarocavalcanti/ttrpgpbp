import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { SubChannelTabs } from './SubChannelTabs'
import type { SubChannel } from './useSubChannels'

const room = (over: Partial<SubChannel> = {}): SubChannel => ({
  id: 'r1',
  channel_id: 'c1',
  name: 'OOC',
  is_archived: false,
  status_text: null,
  visibility: 'all',
  allow_dice: true,
  allow_scenes: true,
  allow_npc: true,
  allow_whispers: true,
  created_by: 'u1',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  ...over,
})

const renderTabs = (props: Partial<Parameters<typeof SubChannelTabs>[0]> = {}) =>
  render(
    <MemoryRouter>
      <SubChannelTabs
        channelId="c1"
        channelName="Goblin Cave"
        subChannels={[]}
        counts={{}}
        activeSubId={null}
        loading={false}
        error={null}
        isGM={false}
        onCreate={vi.fn()}
        onManage={vi.fn()}
        onRetry={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )

describe('SubChannelTabs', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  it('renders nothing for a player when the channel has no rooms', () => {
    const { container } = renderTabs({ subChannels: [] })
    expect(container).toBeEmptyDOMElement()
  })

  it('renders the bar for a GM before the first room exists', () => {
    renderTabs({ subChannels: [], isGM: true })
    expect(screen.getByRole('tablist', { name: 'Rooms' })).toBeInTheDocument()
    // Main is the only tab and is the current view.
    expect(screen.getByRole('tab', { name: 'Main' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Add room' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage rooms' })).toBeInTheDocument()
  })

  it('renders Main + rooms and links them to their routes', () => {
    renderTabs({
      subChannels: [room({ id: 'r1', name: 'OOC' }), room({ id: 'r2', name: 'Dice' })],
    })

    expect(screen.getByRole('tablist', { name: 'Rooms' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Main' })).toHaveAttribute('href', '/channel/c1')
    expect(screen.getByRole('tab', { name: 'OOC' })).toHaveAttribute('href', '/channel/c1/sub/r1')
    expect(screen.getByRole('tab', { name: 'Dice' })).toHaveAttribute('href', '/channel/c1/sub/r2')
  })

  it('marks the active tab from activeSubId', () => {
    renderTabs({ subChannels: [room({ id: 'r1' })], activeSubId: 'r1' })
    expect(screen.getByRole('tab', { name: 'OOC' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Main' })).toHaveAttribute('aria-selected', 'false')
  })

  it('shows an unread dot only for rooms with a positive count', () => {
    renderTabs({
      subChannels: [room({ id: 'r1', name: 'OOC' }), room({ id: 'r2', name: 'Dice' })],
      counts: { r1: 3, r2: 0 },
    })
    expect(screen.getByLabelText('3 unread')).toBeInTheDocument()
    expect(screen.queryByLabelText('0 unread')).not.toBeInTheDocument()
  })

  it('shows an unread dot on Main too', () => {
    // Main keeps its own read mark, so it needs its own dot: opening a room
    // from a notification must not hide unread Main messages.
    renderTabs({ subChannels: [room()], counts: { main: 4, r1: 0 } })
    expect(screen.getByRole('tab', { name: /^Main/ })).toContainElement(screen.getByLabelText('4 unread'))
  })

  it('shows the GM create/manage affordances only for a GM', () => {
    renderTabs({ subChannels: [room()], isGM: true })
    expect(screen.getByRole('button', { name: 'Add room' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage rooms' })).toBeInTheDocument()
  })

  it('renders Add room as a plain-plus icon, not a room-tab-like label (#845)', () => {
    renderTabs({ subChannels: [room()], isGM: true })

    expect(screen.queryByText('+ Room')).not.toBeInTheDocument()
    const icon = screen.getByTestId('add-room-icon')
    const paths = icon.querySelectorAll('path')
    expect(paths).toHaveLength(1)
    expect(paths[0]).toHaveAttribute('d', 'M12 4v16m8-8H4')
  })

  it('gives both GM buttons a background so they stand apart from the tabs (#845)', () => {
    renderTabs({ subChannels: [room()], isGM: true })

    for (const name of ['Add room', 'Manage rooms']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveClass('bg-surface-100')
      expect(button).toHaveClass('dark:bg-surface-800')
      expect(button).toHaveClass('hover:bg-surface-200')
    }
  })

  it('opens create from Add room and the manager from the gear', () => {
    const onCreate = vi.fn()
    const onManage = vi.fn()
    renderTabs({ subChannels: [room()], isGM: true, onCreate, onManage })

    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onManage).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Manage rooms' }))
    expect(onManage).toHaveBeenCalledTimes(1)
    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('hides GM affordances for a player', () => {    renderTabs({ subChannels: [room()], isGM: false })
    expect(screen.queryByRole('button', { name: 'Add room' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage rooms' })).not.toBeInTheDocument()
  })

  it('shows skeleton pills while loading', () => {
    renderTabs({ loading: true })
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('degrades to Main + Retry when the rooms fetch fails', () => {
    const onRetry = vi.fn()
    renderTabs({ error: new Error('boom'), onRetry })
    expect(screen.getByText("Couldn't load rooms")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('shows a lock glyph only on a restricted room (#621 Phase 3)', () => {
    renderTabs({
      subChannels: [room({ id: 'r1', visibility: 'private' }), room({ id: 'r2', visibility: 'all' })],
    })
    expect(screen.getAllByTestId('room-lock')).toHaveLength(1)
  })
})
