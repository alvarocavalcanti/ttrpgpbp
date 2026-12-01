import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { ComponentProps } from 'react'

// src/test/setup.ts swaps the `Markdown` export for MarkdownImpl globally, so
// the real (memoized) component is reached through vi.importActual. MarkdownImpl
// itself is mocked to count render passes — if Markdown's memo bails out, the
// lazy impl is never re-rendered.
const { implCalls } = vi.hoisted(() => ({ implCalls: [] as string[] }))
vi.mock('./MarkdownImpl', () => ({
  default: ({ children }: { children: string }) => {
    implCalls.push(children)
    return <div>{children}</div>
  },
}))

describe('Markdown', () => {
  it('bails out of re-renders when props are shallow-equal (memo, #408)', async () => {
    const { Markdown } = await vi.importActual<typeof import('./Markdown')>('./Markdown')

    const { rerender } = render(<Markdown># Hello</Markdown>)
    await screen.findByText('# Hello')
    expect(implCalls).toEqual(['# Hello'])

    // Same props: memo must bail out — no commit, no markdown re-parse.
    rerender(<Markdown># Hello</Markdown>)
    expect(implCalls).toEqual(['# Hello'])

    // Changed content must still render.
    rerender(<Markdown># Goodbye</Markdown>)
    await screen.findByText('# Goodbye')
    expect(implCalls).toEqual(['# Hello', '# Goodbye'])
  })
})

describe('Markdown line breaks', () => {  it('renders a single newline as <br> when breaks is set', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container } = render(<MarkdownImpl breaks>{'Kind Regards,\nAlvaro'}</MarkdownImpl>)
    expect(container.querySelector('br')).not.toBeNull()
  })

  it('collapses a single newline without breaks (standard markdown)', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container } = render(<MarkdownImpl>{'Kind Regards,\nAlvaro'}</MarkdownImpl>)
    expect(container.querySelector('br')).toBeNull()
  })
})

describe('SpoilerSpan', () => {
  it('maps md-spoiler spans to the control and renders other spans plainly', async () => {
    const { SpoilerSpan } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container, unmount } = render(<SpoilerSpan className="md-spoiler">x</SpoilerSpan>)
    expect(container.querySelector('span[role="button"]')).not.toBeNull()
    unmount()
    const { container: plain } = render(<SpoilerSpan className="plain">x</SpoilerSpan>)
    expect(plain.querySelector('span.plain')?.textContent).toBe('x')
  })
})

describe('markdown tables (#854)', () => {
  const TABLE = ['| Best for | Character |', '| --- | --- |', '| Campaigns | Sheet link |'].join('\n')

  it('wraps a GFM table in an overflow-x-auto container', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container } = render(<MarkdownImpl>{TABLE}</MarkdownImpl>)

    const table = container.querySelector('table')
    expect(table).not.toBeNull()
    expect(table!.parentElement?.tagName).toBe('DIV')
    expect(table!.parentElement).toHaveClass('overflow-x-auto')
    // Keyboard users must be able to scroll the table once it overflows.
    expect(table!.parentElement).toHaveAttribute('tabindex', '0')
    // The cells survive the wrapper instead of being rendered twice.
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(container.querySelectorAll('th')).toHaveLength(2)
  })

  it('does not leak react-markdown\'s node prop onto the table', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container } = render(<MarkdownImpl>{TABLE}</MarkdownImpl>)

    expect(container.querySelector('table')!.hasAttribute('node')).toBe(false)
  })

  it('still honours a caller-supplied table renderer', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const CustomTable = ({ node: _node, ...props }: ComponentProps<'table'> & { node?: unknown }) => (
      <table data-testid="custom-table" {...props} />
    )
    const { container } = render(<MarkdownImpl components={{ table: CustomTable }}>{TABLE}</MarkdownImpl>)

    expect(container.querySelector('table')).toHaveAttribute('data-testid', 'custom-table')
  })

  it('leaves other markdown blocks unwrapped', async () => {
    const { default: MarkdownImpl } = await vi.importActual<typeof import('./MarkdownImpl')>('./MarkdownImpl')
    const { container } = render(<MarkdownImpl>{'Just a paragraph.'}</MarkdownImpl>)

    expect(container.querySelector('p')?.parentElement).not.toHaveClass('overflow-x-auto')
  })
})
