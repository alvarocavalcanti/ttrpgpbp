import { useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ImageViewerModal } from './ImageViewerModal'

interface PortraitButtonProps {
  /** Raw stored value (bucket path or URL); the viewer resolves/signs it. */
  src: string
  /** Human description, e.g. "Hero's portrait". */
  alt: string
  /** Layout classes for the button (e.g. flex-shrink-0). */
  className?: string
  /** Extra classes for the fullscreen image (e.g. invert a black icon). */
  imageClassName?: string
  children: ReactNode
}

// A portrait that opens the shared fullscreen image viewer on click/tap. Both
// the thumbnail child and the modal take the same raw value, so the modal
// reuses the signed-URL cache the thumbnail already populated.
//
// The modal is portaled to <body>: the member list lives inside the sidebar,
// whose transform makes it the containing block for position: fixed and clips
// the "fullscreen" viewer to the drawer without this.
export function PortraitButton({ src, alt, className, imageClassName, children }: PortraitButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${alt} fullscreen`}
        aria-haspopup="dialog"
        // Hit area expands to the 44px touch floor without moving the avatar.
        className={`relative inline-flex cursor-zoom-in rounded-full after:absolute after:-inset-0.5 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 ${className ?? ''}`}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <ImageViewerModal
            src={src}
            alt={alt}
            onClose={() => setOpen(false)}
            imageClassName={imageClassName}
          />,
          document.body
        )}
    </>
  )
}
