import { useState } from 'react'

/**
 * How many times a dialog has been opened. As a form's `key`, it makes each opening a new form:
 * it starts from the record as it is then, and keeps that however the record changes behind it
 * (R30). It goes up on opening only, so the dialog can still fade out when it closes.
 */
export function useOpenings(open: boolean): number {
  const [seen, setSeen] = useState({ open, count: 0 })
  if (open !== seen.open) setSeen({ open, count: seen.count + (open ? 1 : 0) })
  return seen.count
}
