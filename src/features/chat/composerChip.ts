export const chipBase =
  'inline-flex min-h-11 items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-lg border transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500'
export const chipIdle =
  'bg-white dark:bg-surface-800 border-surface-300 dark:border-surface-600 text-surface-700 dark:text-surface-300 hover:bg-surface-50 dark:hover:bg-surface-700 hover:text-primary-600 dark:hover:text-primary-400'
export const chipActive =
  'bg-primary-50 dark:bg-primary-950 border-primary-300 dark:border-primary-800 text-primary-700 dark:text-primary-300'

// Scene-message (parchment) and channel-status (amber) prose styling, shared
// by MessageItem (chat) and ChannelStatusBar (channels). Extracted verbatim
// from those components — do not reformat; literal-assert tests pin these.
//
// The scene's closing paragraph is emphasized by default, but the GM can turn
// that off per scene (#806). Both halves are single static literals so
// Tailwind's scanner still emits every arbitrary-variant class; `proseParchment`
// keeps the combined string byte-identical to the pre-#806 constant.
export const proseParchmentBase =
  'max-w-2xl w-full text-center font-serif text-parchment-ink dark:text-parchment-ink-dark prose prose-chat dark:prose-invert prose-p:text-parchment-ink dark:prose-p:text-parchment-ink-dark prose-headings:text-parchment-ink-strong dark:prose-headings:text-parchment-ink-strong-dark prose-strong:text-parchment-ink-strong dark:prose-strong:text-parchment-ink-strong-dark prose-em:text-parchment-ink dark:prose-em:text-parchment-ink-dark prose-a:text-parchment-ink-strong dark:prose-a:text-parchment-ink-strong-dark prose-blockquote:text-parchment-ink dark:prose-blockquote:text-parchment-ink-dark prose-blockquote:border-parchment-border dark:prose-blockquote:border-parchment-border-dark prose-ul:text-parchment-ink dark:prose-ul:text-parchment-ink-dark prose-ol:text-parchment-ink dark:prose-ol:text-parchment-ink-dark prose-ul:text-left prose-ol:text-left max-w-none break-words'
export const proseParchmentEmphasis =
  '[&>p:last-child]:bg-parchment-shade dark:[&>p:last-child]:bg-parchment-shade-dark [&>p:last-child]:p-4 [&>p:last-child]:mt-6 [&>p:last-child]:rounded-md [&>p:last-child]:shadow-inner [&>p:last-child]:font-bold [&>p:last-child]:italic [&>p:last-child]:text-parchment-ink-strong dark:[&>p:last-child]:text-parchment-ink-strong-dark'
export const proseParchment = `${proseParchmentBase} ${proseParchmentEmphasis}`
export const proseAmber =
  'prose prose-sm prose-chat max-w-none dark:prose-invert text-amber-900 dark:text-amber-200 prose-p:text-amber-900 dark:prose-p:text-amber-200 prose-strong:text-amber-900 dark:prose-strong:text-amber-200 prose-headings:text-amber-900 dark:prose-headings:text-amber-200 prose-em:text-amber-900 dark:prose-em:text-amber-200 prose-a:text-amber-700 dark:prose-a:text-amber-300 prose-blockquote:text-amber-900 dark:prose-blockquote:text-amber-200 prose-blockquote:border-amber-300 dark:prose-blockquote:border-amber-700 prose-ul:text-amber-900 dark:prose-ul:text-amber-200 prose-ol:text-amber-900 dark:prose-ol:text-amber-200'
