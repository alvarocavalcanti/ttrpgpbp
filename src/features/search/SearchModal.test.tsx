import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SearchModal } from './SearchModal'
import { useSearch } from './useSearch'

vi.mock('./useSearch', () => ({
  useSearch: vi.fn()
}))

describe('SearchModal', () => {
  const mockOnClose = vi.fn()
  const mockOnJumpToMessage = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: '',
      setSearchTerm: vi.fn(),
      results: [],
      loading: false,
      error: null,
      retry: vi.fn()
    })
  })

  it('renders initial empty state', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.getByText('Search Messages')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search by keywords...')).toBeInTheDocument()
    expect(screen.getByText('Enter a search term to find messages in this channel')).toBeInTheDocument()
  })

  it('labels the search input for screen readers', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeInTheDocument()
  })

  it('calls onClose when close button is clicked', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.getByText('Close').closest('button')).toHaveClass('min-h-11', 'min-w-11')
    fireEvent.click(screen.getByText('Close'))
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('calls onClose when backdrop is clicked', () => {
    const { container } = render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    const backdrop = container.querySelector('.bg-gray-500')
    fireEvent.click(backdrop!)
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('calls onClose on Escape key', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('renders loading state', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [],
      loading: true,
      error: null,
      retry: vi.fn()
    })
    
    const { container } = render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(container.querySelector('.animate-spin')).toBeInTheDocument()
  })

  it('renders error state with an in-place Retry that re-runs the search', () => {
    const retry = vi.fn()
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [],
      loading: false,
      error: new Error('Failed'),
      retry
    })

    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.getByText(/An error occurred while searching/i)).toBeInTheDocument()
    const retryBtn = screen.getByRole('button', { name: 'Retry' })
    // Touch target (CodeRabbit): 44px box, not a padded text link.
    expect(retryBtn.className).toContain('min-h-11')
    fireEvent.click(retryBtn)
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('renders no results state', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [],
      loading: false,
      error: null,
      retry: vi.fn()
    })
    
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.getByText(/No messages found matching "hello"/i)).toBeInTheDocument()
  })

  it('renders results and handles click', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [
        {
          id: 'msg-1',
          content: 'Hello world',
          created_at: '2023-01-01T12:00:00Z',
          sender: { display_name: 'Hero' }
        } as any
      ],
      loading: false,
      error: null,
      retry: vi.fn()
    })
    
    render(<SearchModal channelId="c1" onClose={mockOnClose} onJumpToMessage={mockOnJumpToMessage} />)
    
    expect(screen.getByText('Hero')).toBeInTheDocument()
    expect(screen.getByText('Hello world')).toBeInTheDocument()

    // Click the result
    fireEvent.click(screen.getByText('Hello world').closest('li')!)
    
    expect(mockOnJumpToMessage).toHaveBeenCalledWith('msg-1')
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('applies dark-mode classes to the result snippet prose', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [
        {
          id: 'msg-1',
          content: 'Hello world',
          created_at: '2023-01-01T12:00:00Z',
          sender: { display_name: 'Hero' }
        } as any
      ],
      loading: false,
      error: null,
      retry: vi.fn()
    })

    const { container } = render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    const prose = container.querySelector('.prose')!
    expect(prose).toHaveClass('dark:prose-invert')
    expect(prose).toHaveClass('text-gray-700', 'dark:text-gray-300')
  })

  it('calls setSearchTerm on input change', () => {
    const mockSetSearchTerm = vi.fn()
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: '',
      setSearchTerm: mockSetSearchTerm,
      results: [],
      loading: false,
      error: null,
      retry: vi.fn()
    })
    
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    
    fireEvent.change(screen.getByPlaceholderText('Search by keywords...'), { target: { value: 'test' } })
    expect(mockSetSearchTerm).toHaveBeenCalledWith('test')
  })

  it('revealing a spoiler in a result does not navigate (#709)', async () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'bridge',
      setSearchTerm: vi.fn(),
      results: [
        {
          id: 'msg-9',
          content: 'Look out ||the bridge is trapped||',
          created_at: '2023-01-01T12:00:00Z',
          sender: { display_name: 'Hero' }
        } as any,
        {
          id: 'msg-10',
          content: 'And ||the cave floods||',
          created_at: '2023-01-01T12:00:00Z',
          sender: { display_name: 'Hero' }
        } as any
      ],
      loading: false,
      error: null,
      retry: vi.fn()
    })

    render(<SearchModal channelId="c1" onClose={mockOnClose} onJumpToMessage={mockOnJumpToMessage} />)

    const controls = await screen.findAllByRole('button', { name: /spoiler/i })
    expect(controls).toHaveLength(2)

    // Click reveal: secret shows, result does not navigate.
    fireEvent.click(controls[0])
    expect(screen.getByText('the bridge is trapped')).toBeInTheDocument()
    expect(mockOnJumpToMessage).not.toHaveBeenCalled()
    expect(mockOnClose).not.toHaveBeenCalled()

    // Keyboard reveal: same, no navigation.
    fireEvent.keyDown(controls[1], { key: 'Enter' })
    expect(screen.getByText('the cave floods')).toBeInTheDocument()
    expect(mockOnJumpToMessage).not.toHaveBeenCalled()
    expect(mockOnClose).not.toHaveBeenCalled()
  })

  it('offers This room / All rooms when a room is open (#621 Phase 4)', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} subChannelId="r1" rooms={[{ id: 'r1', name: 'OOC' }]} />)
    expect(screen.getByRole('button', { name: 'This room' })).toHaveClass('min-h-11')
    expect(screen.getByRole('button', { name: 'All rooms' })).toHaveClass('min-h-11')
    expect(screen.getByRole('button', { name: 'This room' })).toBeInTheDocument()
    expect(useSearch).toHaveBeenCalledWith('c1', 'r1', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'All rooms' }))
    expect(useSearch).toHaveBeenLastCalledWith('c1', 'r1', 'channel')
  })

  it('hides the scope toggle on Main (#621 Phase 4)', () => {
    render(<SearchModal channelId="c1" onClose={mockOnClose} />)
    expect(screen.queryByRole('button', { name: 'This room' })).not.toBeInTheDocument()
    expect(useSearch).toHaveBeenCalledWith('c1', undefined, 'channel')
  })

  it('badges a result with its room name (#621 Phase 4)', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [
        { id: 'msg-1', content: 'Hello world', created_at: '2023-01-01T12:00:00Z', sub_channel_id: 'r1', sender: { display_name: 'Hero' } } as any,
      ],
      loading: false,
      error: null,
      retry: vi.fn(),
    })
    render(<SearchModal channelId="c1" onClose={mockOnClose} subChannelId="r1" rooms={[{ id: 'r1', name: 'OOC' }]} />)
    expect(screen.getByText('OOC')).toBeInTheDocument()
  })

  it('leaves a Main result without a room badge (#621 Phase 4)', () => {
    vi.mocked(useSearch).mockReturnValue({
      searchTerm: 'hello',
      setSearchTerm: vi.fn(),
      results: [
        { id: 'msg-1', content: 'Hello world', created_at: '2023-01-01T12:00:00Z', sub_channel_id: null, sender: { display_name: 'Hero' } } as any,
      ],
      loading: false,
      error: null,
      retry: vi.fn(),
    })
    render(<SearchModal channelId="c1" onClose={mockOnClose} rooms={[{ id: 'r1', name: 'OOC' }]} />)
    expect(screen.queryByText('OOC')).not.toBeInTheDocument()
  })
})
