import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { PortraitButton } from './PortraitButton'

const PORTRAIT = 'https://example.com/hero.png'

describe('PortraitButton', () => {
  it('renders the portrait inside a labelled button', () => {
    render(
      <PortraitButton src={PORTRAIT} alt="Hero's portrait">
        <span>thumb</span>
      </PortraitButton>
    )

    expect(screen.getByText('thumb')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "View Hero's portrait fullscreen" })).toBeInTheDocument()
  })

  it('opens the fullscreen viewer with the raw source', () => {
    render(
      <PortraitButton src={PORTRAIT} alt="Hero's portrait">
        <span>thumb</span>
      </PortraitButton>
    )

    fireEvent.click(screen.getByRole('button', { name: "View Hero's portrait fullscreen" }))

    expect(screen.getByRole('dialog', { name: "Hero's portrait" })).toBeInTheDocument()
    expect(screen.getByAltText("Hero's portrait")).toHaveAttribute('src', PORTRAIT)
  })

  it('portals the viewer out of a transformed ancestor', () => {
    // The member list sits inside the sidebar, which has a transform — that
    // would make the sidebar the containing block for the fixed viewer and
    // clip it to the drawer.
    const { container } = render(
      <div style={{ transform: 'translateX(0)' }}>
        <PortraitButton src={PORTRAIT} alt="Hero's portrait">
          <span>thumb</span>
        </PortraitButton>
      </div>
    )

    fireEvent.click(screen.getByRole('button', { name: "View Hero's portrait fullscreen" }))

    const dialog = screen.getByRole('dialog', { name: "Hero's portrait" })
    expect(container).not.toContainElement(dialog)
    expect(document.body).toContainElement(dialog)
  })

  it('closes with Escape', () => {
    render(
      <PortraitButton src={PORTRAIT} alt="Hero's portrait">
        <span>thumb</span>
      </PortraitButton>
    )

    fireEvent.click(screen.getByRole('button', { name: "View Hero's portrait fullscreen" }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
