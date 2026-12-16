import type { ReactNode } from 'react'
import { nodeKey } from '@fdi/schema/domain'
import { DEFAULT_STATE, encode } from '../urlState.ts'

/** A link to a Food's Explore panel: a real href, followed in-app on click. */
export function ExploreFoodLink({
  id,
  onOpenFood,
  className,
  children,
}: {
  id: string
  onOpenFood: (id: string) => void
  className?: string
  children: ReactNode
}) {
  return (
    <a
      className={className}
      href={`?${encode({ ...DEFAULT_STATE, node: nodeKey('food', id) })}`}
      onClick={(e) => {
        // A modified click is the browser's: it opens the href in a new tab or window.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onOpenFood(id)
      }}
    >
      {children}
    </a>
  )
}
