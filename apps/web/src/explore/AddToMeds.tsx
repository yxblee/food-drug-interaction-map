import { useEffect, useRef, useState } from 'react'
import { PillLabel } from '../PillLabel.tsx'

interface Props {
  name: string
  listed: boolean
  onAdd: () => void
  onOpenMeds: () => void
}

/** A Drug panel's way onto the Medication list, or the note that the Drug is already on it. */
export function AddToMeds({ name, listed, onAdd, onOpenMeds }: Props) {
  const [added, setAdded] = useState(false)
  // Adding removes the button that had focus: hand focus to what replaced it.
  const open = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (added) open.current?.focus()
  }, [added])

  return (
    <div className="panel__meds">
      {listed ? (
        <p>
          On your list ·{' '}
          <button ref={open} className="link-button" onClick={onOpenMeds}>
            Open My meds
          </button>
        </p>
      ) : (
        <button
          className="pill-button"
          aria-label={`Add to My meds: ${name}`}
          onClick={() => {
            onAdd()
            setAdded(true)
          }}
        >
          <PillLabel>Add to My meds</PillLabel>
        </button>
      )}
      <p className="sr-only" role="status">
        {added ? `${name} added to My meds` : ''}
      </p>
    </div>
  )
}
