import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

/** Where EditPage's record is cached. Setting it there is a teammate's change arriving. */
export const RECORD_KEY = ['record on the page']

/** A page with an Edit form that's open, over a record that can change behind it. */
export function EditPage<T>({
  record,
  children,
}: {
  record: T
  children: (record: T, open: boolean, setOpen: (open: boolean) => void) => ReactNode
}) {
  const [open, setOpen] = useState(true)
  const { data } = useQuery<T>({ queryKey: RECORD_KEY, enabled: false })
  return (
    <>
      <button onClick={() => setOpen(true)}>Edit</button>
      {children(data ?? record, open, setOpen)}
    </>
  )
}
