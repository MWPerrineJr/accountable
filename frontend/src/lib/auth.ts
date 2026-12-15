import { createContext, useContext } from 'react'

/** Signing in and out, with a Supabase version for the team and a made-up one for local mode. */
export type AuthClient = {
  local: boolean
  /** The token to send with a request, renewed if it has run out. Null when signed out. */
  getToken(): Promise<string | null>
  /** Throws an Error with the message to show. */
  signIn(email: string, password: string): Promise<void>
  /** Signs out of this browser, its other tabs included. Works without a connection too. */
  signOut(): Promise<void>
  /** Calls back with whether someone is signed in, once now and then each time it's known. */
  onChange(listener: (signedIn: boolean) => void): () => void
}

type Config = { local: true } | { local: false; supabase_url: string; publishable_key: string }

/** Where supabase-js keeps the sign-in in local storage. */
const STORAGE_KEY = 'accountable-sign-in'

/** The tokens themselves stay with supabase-js: it keeps them in local storage and renews them. */
async function supabaseAuth(url: string, publishableKey: string): Promise<AuthClient> {
  // Loaded only here, so local mode starts as fast as it did without it.
  const { createClient, isAuthRetryableFetchError } = await import('@supabase/supabase-js')
  const { auth } = createClient(url, publishableKey, {
    auth: { detectSessionInUrl: false, storageKey: STORAGE_KEY },
  })

  return {
    local: false,
    async getToken() {
      // Asked for every time, as this is what renews a token that has run out.
      const { data, error } = await auth.getSession()
      // Null here would be sent as signed out, and end a sign-in that's still good.
      if (error) throw new Error("Couldn't check your sign-in. Try again in a moment.")
      return data.session?.access_token ?? null
    },
    async signIn(email, password) {
      const { error } = await auth.signInWithPassword({ email: email.trim(), password })
      if (!error) return
      if (error.code === 'invalid_credentials') throw new Error('Wrong email or password.')
      if (isAuthRetryableFetchError(error) && !error.status)
        throw new Error("Couldn't reach the sign-in service. Check your connection and try again.")
      throw new Error("Couldn't sign in. Try again in a moment.")
    },
    async signOut() {
      // Taken away first: supabase-js would try to renew a token that has run out before
      // signing out, which takes about 25 seconds without a connection.
      const stored = localStorage.getItem(STORAGE_KEY)
      localStorage.removeItem(STORAGE_KEY)
      // 'local' is this browser. The default would sign out the person's other devices too.
      await auth.signOut({ scope: 'local' })
      // Then Supabase is told. The sign-in is gone from here even if it can't be.
      if (stored) await auth.admin.signOut(JSON.parse(stored).access_token, 'local')
    },
    onChange(listener) {
      const { data } = auth.onAuthStateChange((_event, session) => listener(session !== null))
      return () => data.subscription.unsubscribe()
    },
  }
}

/** Local mode's made-up user: signed in from the start, and again after a reload. */
function localAuth(): AuthClient {
  let signedIn = true
  const listeners = new Set<(signedIn: boolean) => void>()
  function change(next: boolean) {
    signedIn = next
    listeners.forEach((listener) => listener(next))
  }
  return {
    local: true,
    getToken: async () => null,
    signIn: async () => change(true),
    signOut: async () => change(false),
    onChange(listener) {
      listeners.add(listener)
      listener(signedIn)
      return () => listeners.delete(listener)
    },
  }
}

async function connect(): Promise<AuthClient> {
  const response = await fetch('/config.json')
  if (!response.ok) throw new Error(`/config.json answered ${response.status}`)
  const config = (await response.json()) as Config
  return config.local ? localAuth() : supabaseAuth(config.supabase_url, config.publishable_key)
}

let loading: Promise<AuthClient> | undefined

/** The app's one sign-in client. Two of Supabase's on a page would fight over the session. */
export function loadAuth(): Promise<AuthClient> {
  loading ??= connect().catch((error: unknown) => {
    loading = undefined // so that trying again asks again
    throw error
  })
  return loading
}

export const AuthContext = createContext<AuthClient | null>(null)

/** The sign-in client, inside AuthGate. */
export function useAuth(): AuthClient {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth needs an AuthGate around it')
  return auth
}
