import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { api, ApiError } from '@/api'

export const POLL_MS = 3000
const CHANGES_KEY = 'changes'
const UNKNOWN = -1

/** Whether a page failed because of the server or the connection, so asking again may work. */
export function mayRecover(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500)
}

/**
 * Watches the number that goes up with every save, and refreshes every page when it moves (R30).
 * A page that couldn't load is asked for again each time the number can be read.
 * Returns false until the number has been asked for once. Pages wait for that: if they read
 * their data first, a change landing between the two would never be noticed.
 */
export function useLiveUpdates(): boolean {
  const queryClient = useQueryClient()
  // TanStack Query stops asking by itself while the tab is hidden.
  const changes = useQuery({
    queryKey: [CHANGES_KEY],
    queryFn: api.changes,
    staleTime: 0,
    retry: false,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: 'always',
  })
  const version = changes.data?.version ?? (changes.isError ? UNKNOWN : undefined)
  // A refresh during a save would show the old data for a moment.
  const saving = useIsMutating() > 0
  const shown = useRef<number>(undefined)

  useEffect(() => {
    if (version === undefined || version === shown.current) return
    if (shown.current === undefined) {
      shown.current = version
      return
    }
    if (saving) return
    shown.current = version
    void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== CHANGES_KEY })
  }, [version, saving, queryClient])

  const { dataUpdatedAt } = changes
  useEffect(() => {
    if (!dataUpdatedAt || saving) return
    void queryClient.refetchQueries(
      { type: 'active', predicate: (query) => mayRecover(query.state.error) },
      { cancelRefetch: false },
    )
  }, [dataUpdatedAt, saving, queryClient])

  return changes.isFetched
}
