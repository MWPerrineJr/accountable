import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api, ApiError, type Person } from '@/api'
import { Button } from '@/components/ui/button'
import { mayRecover, POLL_MS } from '@/lib/live'
import { ME_KEY, MeContext } from '@/lib/me'
import ChoosePassword from '@/pages/ChoosePassword'
import { SignInMessage, SignInPanel } from '@/pages/SignIn'

const UNAUTHORIZED = 401
const UNAVAILABLE = 503

/** Why the app can't open. A 503 says why itself, such as a sign-in that couldn't be checked. */
function describeProblem(error: Error): string {
  if (error instanceof ApiError && error.status === UNAVAILABLE) return error.message
  return "Couldn't reach Accountable. Check your connection."
}

function MeProblem({ error, onRetry }: { error: Error; onRetry: () => Promise<unknown> }) {
  const [isTrying, setIsTrying] = useState(false)

  async function tryAgain() {
    setIsTrying(true)
    await onRetry()
    setIsTrying(false)
  }

  return (
    <SignInPanel>
      <div className="grid gap-4">
        <SignInMessage>{describeProblem(error)}</SignInMessage>
        <Button onClick={() => void tryAgain()} disabled={isTrying}>
          Try again
        </Button>
      </div>
    </SignInPanel>
  )
}

/** Whether the app is still shut, so nothing but MeGate is asking the server anything. */
function isWaiting(me: Person | undefined): boolean {
  return !me || me.must_change_password
}

/**
 * Finds out who is signed in before any page opens, and has them choose a password first if
 * they must (R35). It sits outside the router, as AuthGate does, so the address stays as it was.
 */
export function MeGate({ children }: { children: ReactNode }) {
  const me = useQuery({
    queryKey: ME_KEY,
    queryFn: api.me,
    // By default TanStack Query waits for a connection, which would leave the page blank.
    networkMode: 'always',
    // Until the app is open nothing else notices that the server is back (R30).
    refetchInterval: ({ state }) =>
      isWaiting(state.data) && mayRecover(state.error) ? POLL_MS : false,
    // They may have chosen a password in another tab.
    refetchOnWindowFocus: ({ state }) => (isWaiting(state.data) ? 'always' : false),
  })
  // Kept here because asking again clears the query's own error, and the message would flicker.
  const [problem, setProblem] = useState<Error>()
  if (me.error && me.error !== problem) setProblem(me.error)

  if (me.data)
    return (
      <MeContext value={me.data}>
        {me.data.must_change_password ? <ChoosePassword /> : children}
      </MeContext>
    )
  // Only the page's background until it's known. After a 401 the sign-in screen takes over.
  if (!problem || (problem instanceof ApiError && problem.status === UNAUTHORIZED)) return null
  return <MeProblem error={problem} onRetry={me.refetch} />
}
