import type { ReactNode } from 'react'

/** What to do next when there's nothing to show, in Instrument Serif. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <p className="font-serif text-xl text-muted-text italic">{children}</p>
      {action}
    </div>
  )
}

/** Shown while a page's data loads, or when it couldn't. */
export function Loading({ error }: { error?: Error | null }) {
  return (
    <p className="py-16 text-center text-muted-text" role={error ? 'alert' : 'status'}>
      {error ? error.message : 'Loading…'}
    </p>
  )
}
