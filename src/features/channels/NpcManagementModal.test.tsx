import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { ToastProvider } from '../../contexts/ToastContext'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NpcManagementModal } from './NpcManagementModal'
import { useChannelNpcs } from './useChannelNpcs'
import { useImageUpload } from '../../hooks/useImageUpload'

vi.mock('./useChannelNpcs', () => ({
  useChannelNpcs: vi.fn()
}))

vi.mock('../../hooks/useImageUpload', () => ({
  useImageUpload: vi.fn()
}))

vi.mock('../chat/IconPicker', () => ({
  IconPicker: ({ onPick, onClose }: any) => (
    <div data-testid="icon-picker">
      <button type="button" onClick={() => onPick('https://icon/new.svg')}>Pick New Icon</button>
      <button type="button" onClick={onClose}>Close Picker</button>
    </div>
  )
}))

const baseNpcs = [
  { id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://icon/goblin.svg', created_at: '2026-01-01' },
  { id: 'n2', channel_id: 'c1', name: 'Dragon', avatar_url: 'https://icon/dragon.svg', created_at: '2026-01-02' },
]

describe('NpcManagementModal', () => {
  const onUpdate = vi.fn()
  const onClose = vi.fn()

  const mockHook = (overrides: Partial<ReturnType<typeof useChannelNpcs>> = {}) => {
    const base = {
      npcs: baseNpcs,
      loading: false,
      refetch: vi.fn(),
      createNpc: vi.fn().mockResolvedValue(true),
      renameNpc: vi.fn().mockResolvedValue(true),
      repictureNpc: vi.fn().mockResolvedValue(true),
      deleteNpc: vi.fn().mockResolvedValue(true),
    }
    vi.mocked(useChannelNpcs).mockReturnValue({ ...base, ...overrides } as any)
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useImageUpload).mockReturnValue({
      uploadEnabled: true,
      settingsLoading: false,
      uploading: false,
      uploadImage: vi.fn().mockResolvedValue('https://icon/uploaded.svg'),
    } as any)
    mockHook()
  })

  it('renders the roster with names and portraits', () => {
    const { container } = render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    expect(screen.getByText('Goblin King')).toBeInTheDocument()
    expect(screen.getByText('Dragon')).toBeInTheDocument()
    expect(container.querySelectorAll('img').length).toBe(2)
    expect(container.querySelector('img[class*="dark:invert"]')).toBeNull()
  })

  it('links a recommended token-art source', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)

    const link = screen.getByRole('link', { name: 'You See This' })
    expect(link).toHaveAttribute('href', 'https://youseethis.blog')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })

  it('expands the roster icon controls to 44px touch targets', () => {
    // Literal touch-target requirement (UX audit): the small icon controls
    // are real 44px boxes — asserted literally so a sizing regression fails.
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    expect(screen.getByLabelText('Close NPC management')).toHaveClass('min-h-11', 'min-w-11')
    for (const label of ['Rename Goblin King', 'Choose portrait for Goblin King', 'Randomize portrait for Goblin King', 'Upload portrait for Goblin King', 'Delete Goblin King', 'Choose portrait for new NPC', 'Randomize new NPC portrait', 'Upload new NPC portrait']) {
      // The upload controls are labels wrapping a hidden input; the sizing
      // lives on the label, so climb to it when present.
      const control = screen.getByLabelText(label)
      const target = control.closest('label') ?? control
      expect(target.className).toContain('h-11')
      expect(target.className).toContain('w-11')
      expect(target.className).toContain('items-center')
      expect(target.className).toContain('justify-center')
    }
    // The cancel control exists only mid-rename.
    fireEvent.click(screen.getByLabelText('Rename Goblin King'))
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save.className).toContain('min-h-11')
    expect(save.className).toContain('min-w-11')
    const cancel = screen.getByLabelText('Cancel rename')
    expect(cancel.className).toContain('h-11')
    expect(cancel.className).toContain('w-11')
    expect(cancel.className).toContain('justify-center')
  })

  it('stacks each NPC row and the add form so names and the input get full width (#853)', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)

    // Column on phones, single row from `sm` up: the name gets the full width
    // instead of the ~60px left over by a 5-button action cluster.
    const row = screen.getByText('Goblin King').closest('li')!
    expect(row).toHaveClass('flex-col')
    expect(row).toHaveClass('sm:flex-row')

    // The action cluster wraps rather than overflowing on a 320px viewport.
    expect(screen.getByLabelText('Rename Goblin King').parentElement).toHaveClass('flex-wrap')

    // Add NPC: the text field owns a full-width row of its own.
    expect(screen.getByLabelText('New NPC name')).toHaveClass('w-full')
    expect(screen.getByLabelText('New NPC name')).toHaveClass('min-h-11')
  })

  it('inverts game-icons roster portraits but not uploaded ones', () => {
    mockHook({
      npcs: [
        { id: 'n1', channel_id: 'c1', name: 'Goblin King', avatar_url: 'https://api.iconify.design/game-icons/goblin-head.svg', created_at: '2026-01-01' },
        { id: 'n2', channel_id: 'c1', name: 'Dragon', avatar_url: 'https://icon/dragon.svg', created_at: '2026-01-02' },
      ],
    })
    const { container } = render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    const inverted = container.querySelector('img[class*="dark:invert"]')
    expect(inverted?.getAttribute('src')).toBe('https://api.iconify.design/game-icons/goblin-head.svg')
    expect(container.querySelector('img[src="https://icon/dragon.svg"]')).not.toHaveClass('dark:invert')
  })

  it('shows an empty state when no NPCs exist', () => {
    mockHook({ npcs: [] })
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    expect(screen.getByText(/No NPCs yet/)).toBeInTheDocument()
  })

  it('renames an NPC on save', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Rename Goblin King'))
    const input = screen.getByLabelText('NPC name') as HTMLInputElement
    expect(input).toHaveAttribute('maxLength', '40')
    fireEvent.change(input, { target: { value: 'Goblin Prince' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => {
      expect(vi.mocked(useChannelNpcs).mock.results[0].value.renameNpc).toHaveBeenCalledWith('n1', 'Goblin Prince')
    })
  })

  it('deletes an NPC after confirmation', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Delete Goblin King'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete NPC "Goblin King"?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(vi.mocked(useChannelNpcs).mock.results[0].value.deleteNpc).toHaveBeenCalledWith('n1')
    })
  })

  it('does not delete when confirmation is cancelled', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Delete Goblin King'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(vi.mocked(useChannelNpcs).mock.results[0].value.deleteNpc).not.toHaveBeenCalled()
  })

  it('adds a new NPC', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    const input = screen.getByLabelText('New NPC name') as HTMLInputElement
    expect(input).toHaveAttribute('maxLength', '40')
    fireEvent.change(input, { target: { value: 'Orc Warlord' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => {
      const { createNpc } = vi.mocked(useChannelNpcs).mock.results[0].value
      expect(createNpc).toHaveBeenCalled()
      const [, avatar] = (createNpc as any).mock.calls[0]
      expect(avatar).toMatch(/^https:\/\/api\.iconify\.design\/game-icons\//)
    })
  })

  it('rejects an empty new NPC name', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByText('Add'))
    expect(vi.mocked(useChannelNpcs).mock.results[0].value.createNpc).not.toHaveBeenCalled()
    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Enter a name for the NPC.')
    expect(error).toHaveAttribute('id', 'new-npc-name-error')
    const input = screen.getByLabelText('New NPC name')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'new-npc-name-error')
    // Inline, not a toast: a validation message must point at the field.
    expect(screen.getByTestId('toast-container')).not.toHaveTextContent('Enter a name for the NPC.')
  })

  it('clears the empty NPC name error once the GM types a name', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByText('Add'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a name for the NPC.')

    const input = screen.getByLabelText('New NPC name')
    fireEvent.change(input, { target: { value: 'Orc' } })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('shows an empty rename error inline and keeps the editor open', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Rename Goblin King'))
    const input = screen.getByLabelText('NPC name')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(vi.mocked(useChannelNpcs).mock.results[0].value.renameNpc).not.toHaveBeenCalled()
    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Enter a name for the NPC.')
    expect(input).toHaveAttribute('aria-describedby', 'npc-rename-error')
    expect(input).toHaveValue('   ')
    expect(screen.getByTestId('toast-container')).not.toHaveTextContent('Enter a name for the NPC.')
  })

  it('keeps the rename error when the GM types in the Add field', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Rename Goblin King'))
    fireEvent.change(screen.getByLabelText('NPC name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a name for the NPC.')

    fireEvent.change(screen.getByLabelText('New NPC name'), { target: { value: 'Orc' } })

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name for the NPC.')
  })

  it('shows add and rename errors at the same time, each on its own field', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)

    fireEvent.click(screen.getByLabelText('Rename Goblin King'))
    fireEvent.change(screen.getByLabelText('NPC name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByText('Add'))

    const alerts = screen.getAllByRole('alert')
    expect(alerts).toHaveLength(2)
    expect(screen.getByText('Enter a name for the NPC.', { selector: '#npc-rename-error' })).toBeInTheDocument()
    expect(screen.getByText('Enter a name for the NPC.', { selector: '#new-npc-name-error' })).toBeInTheDocument()

    expect(screen.getByLabelText('NPC name')).toHaveAttribute('aria-describedby', 'npc-rename-error')
    expect(screen.getByLabelText('NPC name')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('New NPC name')).toHaveAttribute('aria-describedby', 'new-npc-name-error')
    expect(screen.getByLabelText('New NPC name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('repictures an NPC from the icon picker', async () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Choose portrait for Goblin King'))
    expect(screen.getByTestId('icon-picker')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Pick New Icon'))
    await waitFor(() => {
      expect(vi.mocked(useChannelNpcs).mock.results[0].value.repictureNpc).toHaveBeenCalledWith('n1', 'https://icon/new.svg')
    })
  })

  it('closes on backdrop click', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByRole('dialog').previousElementSibling!)
    expect(onClose).toHaveBeenCalled()
  })

  it('Escape with the icon picker open closes only the picker, not the modal', () => {
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    fireEvent.click(screen.getByLabelText('Choose portrait for Goblin King'))
    expect(screen.getByTestId('icon-picker')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    // The picker itself handles this Escape (real IconPicker closes via
    // useEscapeToClose); simulate it closing, then Escape reaches the modal.
    fireEvent.click(screen.getByText('Close Picker'))
    expect(screen.queryByTestId('icon-picker')).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('shows an error banner and retries on demand', async () => {
    const refetch = vi.fn()
    mockHook({ npcs: [], error: new Error('boom'), refetch })
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={vi.fn()} onUpdate={vi.fn()} /></ToastProvider>)
    expect(screen.getByText("Couldn't load your NPCs.")).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    // Failed fetch must not masquerade as an empty roster.
    expect(screen.queryByText(/No NPCs yet/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Retry'))
    expect(refetch).toHaveBeenCalled()
  })

  it('shows a loading state', () => {
    mockHook({ loading: true })
    render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
  })

  it('applies dark-mode surface classes to surfaces, rows, and inputs', () => {
    const { container } = render(<ToastProvider><NpcManagementModal channelId="c1" onClose={onClose} onUpdate={onUpdate} /></ToastProvider>)
    expect(screen.getByRole('dialog')).toHaveClass('bg-white', 'dark:bg-gray-800')
    const row = container.querySelector('li')!
    expect(row).toHaveClass('dark:bg-gray-900')
    expect(screen.getByLabelText('New NPC name')).toHaveClass('dark:bg-gray-800')
    expect(screen.getByText('Goblin King')).toHaveClass('dark:text-gray-100')
  })
})
