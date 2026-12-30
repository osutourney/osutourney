import { Input } from '@osutourney/ui';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import './workspace-scores-grid.css';

/** Input that commits after the user stops typing, without fighting remote updates. */
export function DebouncedInput({
  value,
  onCommit,
  delay = 500,
  ...props
}: {
  value: string
  onCommit: (value: string) => void
  delay?: number
  className?: string
  style?: CSSProperties
  placeholder?: string
  disabled?: boolean
  type?: string
  inputMode?: "numeric" | "text"
  min?: number | string
  max?: number | string
  title?: string
  "aria-label"?: string
}) {
  const [draft, setDraft] = useState(value)
  const committed = useRef(value)
  const commitRef = useRef(onCommit)

  useEffect(() => {
    commitRef.current = onCommit
  }, [onCommit])

  useEffect(() => {
    // A value that arrives while typing must not erase what is being typed.
    const before = committed.current
    committed.current = value
    setDraft((current) => (current === before ? value : current))
  }, [value])

  useEffect(() => {
    if (draft === committed.current) return
    const handle = window.setTimeout(() => {
      committed.current = draft
      commitRef.current(draft)
    }, delay)
    return () => window.clearTimeout(handle)
  }, [draft, delay])

  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  // Leaving the sheet before the delay still saves.
  useEffect(
    () => () => {
      if (draftRef.current === committed.current) return
      committed.current = draftRef.current
      commitRef.current(draftRef.current)
    },
    [],
  )

  return <Input {...props} value={draft} onChange={(event) => setDraft(event.target.value)} />
}
