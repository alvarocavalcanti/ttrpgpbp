import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { SafetyToolsModal } from './SafetyToolsModal'
import { supabase } from '../../lib/supabase'

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn()
  }
}))

describe('SafetyToolsModal', () => {
  it('renders safety tools doc link when URL provided', () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) } as any)
    render(<SafetyToolsModal channelId="c1" safetyToolsUrl="https://docs.google.com/doc" isGM={false} onClose={vi.fn()} />)

    expect(screen.getByLabelText('Close safety tools')).toHaveClass('min-h-11', 'min-w-11')
    const link = screen.getByText('Open Safety Tools Doc')
    expect(link).toBeInTheDocument()
    expect(link.closest('a')).toHaveAttribute('href', 'https://docs.google.com/doc')
  })

  it('displays Lines and Veils content', async () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: { channel_id: 'c1', lines: 'no gore\nno harm to children', veils: 'romance stays off-screen', updated_at: '2026-01-01' }, error: null }) }) }) } as any)
    render(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={false} onClose={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText(/no gore/)).toBeInTheDocument()
      expect(screen.getByText(/romance stays off-screen/)).toBeInTheDocument()
    })
  })

  it('shows placeholder copy when no Lines & Veils are set', async () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) } as any)
    render(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={false} onClose={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText(/No Lines set/)).toBeInTheDocument()
      expect(screen.getByText(/No Veils set/)).toBeInTheDocument()
    })
  })

  it('shows GM edit hint only for GMs', async () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) } as any)
    const { rerender } = render(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={true} onClose={vi.fn()} />)
    await waitFor(() => {
      expect(screen.getByText(/Edit Lines & Veils in Channel Settings/)).toBeInTheDocument()
    })

    rerender(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={false} onClose={vi.fn()} />)
    expect(screen.queryByText(/Edit Lines & Veils in Channel Settings/)).not.toBeInTheDocument()
  })

  it('calls onClose when backdrop clicked', () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }) } as any)
    const mockOnClose = vi.fn()
    render(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={false} onClose={mockOnClose} />)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    fireEvent.click(screen.getByRole('dialog').previousElementSibling!)
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('offers a Retry instead of claiming no safety tools are set when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mockMaybeSingle = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({ data: { channel_id: 'c1', lines: 'no gore', veils: null }, error: null })
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle }) }) } as any)

    render(<SafetyToolsModal channelId="c1" safetyToolsUrl={null} isGM={false} onClose={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn't load the safety tools/)
    expect(screen.queryByText(/No Lines set/)).not.toBeInTheDocument()
    expect(screen.queryByText(/No Veils set/)).not.toBeInTheDocument()

    const retry = screen.getByRole('button', { name: 'Retry' })
    expect(retry.className).toContain('min-h-11')

    fireEvent.click(retry)

    await waitFor(() => expect(screen.getByText(/no gore/)).toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2)
  })
})
