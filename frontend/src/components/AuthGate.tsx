import { useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { setAuth } from '@/api'
import { Button } from '@/components/ui/button'
import { AuthContext, loadAuth, type AuthClient } from '@/lib/auth'
import SignIn, { SignInMessage, SignInPanel } from '@/pages/SignIn'

/**
 * Shows the app to a signed-in person and the sign-in screen to anyone else. It sits outside
 * the router, so the address stays as it was and opens once they've signed in.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [auth, setClient] = useState<AuthClient>()
  const [signedIn, setSignedIn] = useState<boolean>()
  // Goes up at every sign-in and sign-out. React can show the two as one change, and the last
  // person's page would then stay open for the next.
  const [visit, setVisit] = useState(0)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let unsubscribe = () => {}
    let last: boolean | undefined

    function onChange(next: boolean) {
      if (next === last) return // supabase-js says so again whenever the tab is shown
      last = next
      // Both ways: an answer that was on its way at sign-out can land after it.
      queryClient.clear()
      toast.dismiss() // an Undo left on the screen would belong to the last person
      setSignedIn(next)
      setVisit((count) => count + 1)
    }

    loadAuth().then(
      (client) => {
        if (stopped) return
        setAuth(client)
        setClient(client)
        unsubscribe = client.onChange(onChange)
      },
      () => {
        if (!stopped) setFailed(true)
      },
    )
    return () => {
      stopped = true
      unsubscribe()
    }
  }, [queryClient, attempt])

  function tryAgain() {
    setFailed(false)
    setAttempt((count) => count + 1)
  }

  if (failed)
    return (
      <SignInPanel>
        <div className="grid gap-4">
          <SignInMessage>Couldn't reach Accountable. Check your connection.</SignInMessage>
          <Button onClick={tryAgain}>Try again</Button>
        </div>
      </SignInPanel>
    )
  // Only the page's background until it's known, so neither screen flashes past.
  if (!auth || signedIn === undefined) return null
  return (
    <AuthContext value={auth}>
      <Fragment key={visit}>{signedIn ? children : <SignIn />}</Fragment>
    </AuthContext>
  )
}
