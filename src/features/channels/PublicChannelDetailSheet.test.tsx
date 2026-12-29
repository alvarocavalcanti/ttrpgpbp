import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { PublicChannelDetailSheet } from './PublicChannelDetailSheet'
import { usePublicChannelApply } from './usePublicChannelApply'
import { useToast } from '../../contexts/ToastContext'
import { supabase } from '../../lib/supabase'
import { trackEvent } from '../../lib/analytics'
import { copyToClipboard } from '../../lib/clipboard'

vi.mock('./usePublicChannelApply', () => ({
  usePublicChannelApply: vi.fn(),
}))

vi.mock('../../contexts/ToastContext', () => ({
  useToast: vi.fn(),
}))

vi.mock('../../lib/analytics', () => ({
  trackEvent: vi.fn(),
}))

vi.mock('../../lib/clipboard', () => ({
  copyToClipboard: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(),
  },
}))

const detail = {
  id: 'c1',
  name: 'Listed Game',
  gm_display_name: 'Aria',
  game_system: 'shadowdark',
  description: 'A weekly game.',
  constraints: 'Be kind; post most days.',
  member_count: 4,
  last_message_at: null,
  application_prompt: 'Why do you want to join?',
  is_member: false,
  pending_request_id: null as string | null,
}

function mockApply(overrides: Record<string, unknown> = {}) {
  const apply = vi.fn().mockResolvedValue(undefined)
  const withdraw = vi.fn().mockResolvedValue(undefined)
  vi.mocked(usePublicChannelApply).mockReturnValue({
    detail,
    loading: false,
    error: null,
    busy: false,
    refetch: vi.fn(),
    apply,
    withdraw,
    ...overrides,
  } as any)
  return { apply, withdraw }
}

function renderSheet() {
  return render(
    <MemoryRouter>
      <PublicChannelDetailSheet channelId="c1" gameSystem="shadowdark" onClose={vi.fn()} />
    </MemoryRouter>,
  )
}

describe('PublicChannelDetailSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useToast).mockReturnValue({ addToast: vi.fn(), removeToast: vi.fn() } as any)
  })

  it('renders a spinner while the listing loads', () => {
    mockApply({ loading: true, detail: null })

    renderSheet()
    // The sheet is a portaled BottomSheet, so it is not in the render container.
    expect(screen.getByRole('dialog', { name: 'Game listing' }).querySelector('.animate-spin')).toBeInTheDocument()
  })

  it('renders an error state with a Retry that refetches', () => {
    const refetch = vi.fn()
    mockApply({ error: new Error('nope'), detail: null, refetch })

    renderSheet()
    expect(screen.getByRole('alert')).toHaveTextContent(/Couldn't load this listing/)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('renders the listing copy, GM, member count, and the prompt', () => {
    mockApply()

    renderSheet()
    expect(screen.getByText('A weekly game.')).toBeInTheDocument()
    expect(screen.getByText('Be kind; post most days.')).toBeInTheDocument()
    expect(screen.getByText(/Run by Aria/)).toBeInTheDocument()
    expect(screen.getByText(/4 members/)).toBeInTheDocument()
    expect(screen.getByText('Why do you want to join?')).toBeInTheDocument()
  })

  it('renders GM-authored copy as text, never HTML', () => {
    mockApply({ detail: { ...detail, description: '<b>not bold</b>' } })

    const { container } = renderSheet()
    expect(screen.getByText('<b>not bold</b>')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })

  it('makes links in the description and expectations tappable', () => {
    mockApply({
      detail: {
        ...detail,
        description: 'Recruiting at https://example.com/recruit.',
        constraints: 'Session notes: www.example.com/notes',
      },
    })

    renderSheet()

    const descriptionLink = screen.getByRole('link', { name: 'https://example.com/recruit' })
    expect(descriptionLink).toHaveAttribute('href', 'https://example.com/recruit')
    expect(descriptionLink).toHaveAttribute('target', '_blank')
    expect(descriptionLink).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc')

    const constraintsLink = screen.getByRole('link', { name: 'www.example.com/notes' })
    expect(constraintsLink).toHaveAttribute('href', 'https://www.example.com/notes')
  })

  it('fires listing_open once on open', () => {
    mockApply()

    renderSheet()
    expect(trackEvent).toHaveBeenCalledWith('listing_open', { game_system: 'shadowdark' })
  })

  it('applies with the character name and answer and fires listing_apply_submit', async () => {
    const { apply } = mockApply()

    renderSheet()
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'hello' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Apply to join' }).closest('form')!)

    await waitFor(() => expect(apply).toHaveBeenCalledWith('Aria', 'hello'))
    expect(trackEvent).toHaveBeenCalledWith('listing_apply_submit', { game_system: 'shadowdark' })
  })

  it('disables Apply until both the character name and prompted answer are entered', () => {
    mockApply()

    renderSheet()
    const submit = screen.getByRole('button', { name: 'Apply to join' })
    expect(submit).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    expect(submit).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: '   ' } })
    expect(submit).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'I love weekly games.' } })
    expect(submit).not.toBeDisabled()
  })

  it('uses the GM prompt as the answer label and describes the answer limit', () => {
    mockApply()

    renderSheet()
    const answer = screen.getByRole('textbox', { name: 'Why do you want to join?' })
    expect(answer).toBeRequired()
    expect(answer).toHaveAttribute('aria-describedby', 'applyAnswerHint')
    expect(screen.getAllByText('Why do you want to join?')).toHaveLength(1)
    expect(screen.getByText('Up to 1000 characters.')).toHaveAttribute('id', 'applyAnswerHint')
  })

  it('ignores a whitespace-only prompted answer on direct form submit', () => {
    const { apply } = mockApply()

    renderSheet()
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: '   ' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Apply to join' }).closest('form')!)

    expect(apply).not.toHaveBeenCalled()
  })

  it('keeps the answer optional and labelled Your answer without a prompt', async () => {
    const { apply } = mockApply({ detail: { ...detail, application_prompt: null } })

    renderSheet()
    const answer = screen.getByRole('textbox', { name: 'Your answer' })
    expect(answer).not.toBeRequired()
    expect(screen.getByText('Up to 1000 characters.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    const submit = screen.getByRole('button', { name: 'Apply to join' })
    expect(submit).not.toBeDisabled()
    fireEvent.submit(submit.closest('form')!)

    await waitFor(() => expect(apply).toHaveBeenCalledWith('Aria', ''))
  })

  it('treats a whitespace-only prompt as no prompt', () => {
    mockApply({ detail: { ...detail, application_prompt: '   ' } })

    renderSheet()
    expect(screen.getByRole('textbox', { name: 'Your answer' })).not.toBeRequired()
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    expect(screen.getByRole('button', { name: 'Apply to join' })).not.toBeDisabled()
  })

  it('caps the character name at 20 and the answer at 1000 characters', () => {
    mockApply()

    renderSheet()
    expect(screen.getByLabelText('Character name')).toHaveAttribute('maxlength', '20')
    const answer = screen.getByLabelText('Why do you want to join?')
    const atLimit = '😀'.repeat(1000)
    fireEvent.change(answer, { target: { value: atLimit } })
    expect(answer).toHaveValue(atLimit)
    fireEvent.change(answer, { target: { value: `${atLimit}x` } })
    expect(answer).toHaveValue(atLimit)
  })

  it('shows the server message when an application is rejected', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    // rpc() rejects with a plain PostgrestError object, not an Error instance.
    const apply = vi.fn().mockRejectedValue({ message: 'You already have a pending application for this channel.' })
    mockApply({ apply })

    renderSheet()
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
    fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'hello' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Apply to join' }).closest('form')!)

    await waitFor(() =>
      expect(addToast).toHaveBeenCalledWith('You already have a pending application for this channel.', 'error'),
    )
  })

  it('shows the server message when a withdrawal is rejected', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    const withdraw = vi.fn().mockRejectedValue({ message: 'That application is no longer pending.' })
    mockApply({ detail: { ...detail, pending_request_id: 'req-1' }, withdraw })

    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw application' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw your application?' })).getByRole('button', { name: 'Withdraw' }))

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('That application is no longer pending.', 'error'))
  })

  it('omits the copy sections when the GM left them blank', () => {
    mockApply({ detail: { ...detail, description: null, constraints: null } })

    renderSheet()
    expect(screen.queryByText('About this game')).not.toBeInTheDocument()
    expect(screen.queryByText('What the GM expects')).not.toBeInTheDocument()
  })

  it('shows a pending state with a Withdraw action', async () => {
    const { withdraw } = mockApply({ detail: { ...detail, pending_request_id: 'req-1' } })

    renderSheet()
    expect(screen.getByText(/waiting for the GM/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw application' }))
    expect(withdraw).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw your application?' })).getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => expect(withdraw).toHaveBeenCalledWith('req-1'))
  })

  it('keeps the application pending when the withdraw confirmation is cancelled', () => {
    const { withdraw } = mockApply({ detail: { ...detail, pending_request_id: 'req-1' } })

    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw application' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(withdraw).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Withdraw your application?' })).not.toBeInTheDocument()
    expect(screen.getByText(/waiting for the GM/)).toBeInTheDocument()
  })

  it('shows an Open channel link for a member', () => {
    mockApply({ detail: { ...detail, is_member: true } })

    renderSheet()
    const link = screen.getByRole('link', { name: 'Open channel' })
    expect(link).toHaveAttribute('href', '/channel/c1')
    // A member gets no apply form.
    expect(screen.queryByLabelText('Character name')).not.toBeInTheDocument()
  })

  describe('report a listing (#674)', () => {
    const acceptReport = () =>
      fireEvent.click(screen.getByRole('checkbox', { name: /I understand this report goes to the server admin/ }))

    it('offers reporting to a non-member and submits the reason', async () => {
      const addToast = vi.fn()
      vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
      vi.mocked(supabase.rpc).mockResolvedValue({ error: null } as any)
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: 'Recruiting for a paid game' },
      })
      acceptReport()
      fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

      await waitFor(() =>
        expect(supabase.rpc).toHaveBeenCalledWith('report_channel_listing', {
          p_channel_id: 'c1',
          p_reason: 'Recruiting for a paid game',
        }),
      )
      expect(addToast).toHaveBeenCalledWith(
        'Thanks — the report is with the server admin. You can message the server admin directly from Messages → Message Admin.',
        'success',
      )
      // The prompt closes on success.
      await waitFor(() =>
        expect(screen.queryByLabelText('Why are you reporting this listing?')).not.toBeInTheDocument(),
      )
    })

    it('caps the reason at input, matching the server', () => {
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))

      expect(screen.getByLabelText('Why are you reporting this listing?')).toHaveAttribute('maxlength', '500')
    })

    it('surfaces the server message when the report is refused', async () => {
      const addToast = vi.fn()
      vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
      vi.mocked(supabase.rpc).mockResolvedValue({
        error: { message: 'A report for this listing is already open.' },
      } as any)
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: 'again' },
      })
      acceptReport()
      fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

      await waitFor(() =>
        expect(addToast).toHaveBeenCalledWith('A report for this listing is already open.', 'error'),
      )
    })

    it('does not offer reporting to a member', () => {
      mockApply({ detail: { ...detail, is_member: true } })

      renderSheet()
      expect(screen.queryByRole('button', { name: 'Report this listing' })).not.toBeInTheDocument()
    })

    it('ignores a second submit while the first is still in flight', async () => {
      let resolveReport!: (value: { error: null }) => void
      const pending = new Promise<{ error: null }>((resolve) => {
        resolveReport = resolve
      })
      vi.mocked(supabase.rpc).mockReturnValue(pending as any)
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: 'spam' },
      })
      const submit = screen.getByRole('button', { name: 'Submit report' })
      acceptReport()
      fireEvent.click(submit)
      fireEvent.click(submit)

      await act(async () => {
        resolveReport({ error: null })
        await pending
      })

      // One round-trip, not two: the second would come back refused as a
      // duplicate and confuse the reporter.
      expect(supabase.rpc).toHaveBeenCalledTimes(1)
    })

    it('refuses a blank reason without a round-trip', () => {
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: '   ' },
      })
      acceptReport()

      // Whitespace does not unlock Submit (#789).
      expect(screen.getByRole('button', { name: 'Submit report' })).toBeDisabled()
      fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('shows listing-specific consequences and never promises a suspension', () => {
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))

      expect(
        screen.getByText(/A listing that breaks the Acceptable Use Policy can be taken down\./),
      ).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /the listing can be taken down/ })).not.toBeChecked()
      // The message flow's promise must never appear on a listing report.
      expect(screen.queryByText(/suspended or terminated/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: /account being suspended/ })).not.toBeInTheDocument()
    })

    it('gates Submit behind the consent box', () => {
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: 'spam' },
      })

      expect(screen.getByRole('button', { name: 'Submit report' })).toBeDisabled()
      acceptReport()
      expect(screen.getByRole('button', { name: 'Submit report' })).toBeEnabled()
    })

    it('reveals help guidance without navigating away or losing the typed reason', () => {
      mockApply()

      renderSheet()
      fireEvent.click(screen.getByRole('button', { name: 'Report this listing' }))
      fireEvent.change(screen.getByLabelText('Why are you reporting this listing?'), {
        target: { value: 'paid recruitment' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Learn more' }))

      expect(screen.getByRole('link', { name: 'Read more in Help' })).toHaveAttribute(
        'href',
        '/help/lobby#reporting-a-listing',
      )
      // The sheet stays mounted — same dialog, same typed reason.
      expect(screen.getByLabelText('Why are you reporting this listing?')).toHaveValue('paid recruitment')
      expect(screen.getByRole('checkbox', { name: /the listing can be taken down/ })).not.toBeChecked()
    })
  })

  it('shows the not-listed state when the listing is gone', () => {
    mockApply({ detail: null })

    renderSheet()

    expect(screen.getByText("This game isn't listed.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('copies the shareable public game link (#755)', async () => {
    const addToast = vi.fn()
    vi.mocked(useToast).mockReturnValue({ addToast, removeToast: vi.fn() } as any)
    mockApply()

    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Copy public link' }))

    await waitFor(() => {
      expect(copyToClipboard).toHaveBeenCalledWith(`${window.location.origin}/game/c1`)
      expect(addToast).toHaveBeenCalledWith('Public game link copied!', 'success')
    })
  })

  describe('dirty-state discard guard (#850)', () => {
    const discardDialog = () => screen.queryByRole('dialog', { name: 'Discard application?' })

    function renderWithClose() {
      const onClose = vi.fn()
      render(
        <MemoryRouter>
          <PublicChannelDetailSheet channelId="c1" gameSystem="shadowdark" onClose={onClose} />
        </MemoryRouter>,
      )
      // The sheet's own backdrop is the direct aria-hidden child of the dialog
      // root; scoping to it avoids matching a ConfirmDialog's backdrop. The
      // sheet is portaled to document.body, so find it by its dialog name.
      const backdrop = () =>
        screen.getByRole('dialog', { name: 'Listed Game' }).querySelector('[aria-hidden="true"]') as HTMLElement
      return { onClose, backdrop }
    }

    it('closes a clean application sheet in one action', () => {
      const { onClose, backdrop } = renderWithClose()

      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(discardDialog()).not.toBeInTheDocument()

      fireEvent.click(backdrop())
      expect(onClose).toHaveBeenCalledTimes(2)

      fireEvent.keyDown(window, { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(3)
    })

    it('asks before discarding a typed application', () => {
      const { onClose } = renderWithClose()

      fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'I would love to play.' } })
      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))

      expect(discardDialog()).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('guards Escape and the backdrop too', () => {
      const { onClose, backdrop } = renderWithClose()

      fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })

      fireEvent.keyDown(window, { key: 'Escape' })
      expect(discardDialog()).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(discardDialog()).not.toBeInTheDocument()

      fireEvent.click(backdrop())
      expect(discardDialog()).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('keeps the application when the confirm is cancelled, closes on discard', () => {
      const { onClose } = renderWithClose()

      fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'I would love to play.' } })
      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.getByLabelText('Why do you want to join?')).toHaveValue('I would love to play.')
      expect(onClose).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('treats an empty apply form as clean', () => {
      const { onClose } = renderWithClose()

      fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: '   ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(discardDialog()).not.toBeInTheDocument()
    })

    it('does not demand a discard prompt after the application was sent', async () => {
      const { onClose } = renderWithClose()

      fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Aria' } })
      fireEvent.change(screen.getByLabelText('Why do you want to join?'), { target: { value: 'I would love to play.' } })
      fireEvent.submit(screen.getByRole('button', { name: 'Apply to join' }).closest('form')!)

      await waitFor(() => expect(screen.getByRole('button', { name: 'Apply to join' })).toBeEnabled())
      fireEvent.click(screen.getByRole('button', { name: 'Close options' }))

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(discardDialog()).not.toBeInTheDocument()
    })
  })
})
