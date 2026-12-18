import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import type { AuthClient } from '@/lib/auth'
import { ME_KEY } from '@/lib/me'

// Types, as the API sends them

export type Role = 'manager' | 'rep'

/** Who added and last changed a record. A name is null when it isn't known who it was (R37). */
export type WhoAndWhen = {
  created_at: string
  created_by: string | null
  updated_at: string
  updated_by: string | null
}

export type Person = {
  id: number
  name: string
  email: string
  role: Role
  must_change_password: boolean
}
/** Someone just added or reset. This is the only time their temporary password is seen. */
export type PersonWithPassword = { person: Person; temporary_password: string }

export type PersonInput = { name: string; email: string; role: Role }
/** Every change to people carries the password of the manager making it (R36). */
type Confirmed = { your_password: string }

/** On an edit: the record's `updated_at` when the form opened, so a clash is refused (R31). */
export type Seen = { seen_updated_at?: string }

// Requests

/** An API failure. A 422 carries a message for each field. */
export class ApiError extends Error {
  status: number
  fieldErrors: Record<string, string>

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

/** The zone this browser is in, so the server's "today" is the same as the person's. */
function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

let auth: AuthClient | undefined

/** Where requests get their token. AuthGate sets it before any page opens. */
export function setAuth(client: AuthClient): void {
  auth = client
}

async function getToken(): Promise<string | null> {
  try {
    return (await auth?.getToken()) ?? null
  } catch (error) {
    throw new ApiError(503, (error as Error).message)
  }
}

/** One call to the API. Each area's calls are made with it. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getToken()
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Time-Zone': timeZone(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Couldn't reach Accountable. Check it's still running.")
  }
  if (response.status === 204) return undefined as T
  if (response.status === 401) void auth?.signOut() // the sign-in screen takes over
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = typeof payload.detail === 'string' ? payload.detail : 'Something went wrong.'
    throw new ApiError(response.status, detail, payload.errors ?? {})
  }
  return payload as T
}

/** The calls that belong to no area. An area has its own, such as `crmApi` in `crm/api.ts`. */
export const api = {
  changes: () => request<{ version: number }>('GET', '/changes'),

  me: () => request<Person>('GET', '/me'),
  choosePassword: (currentPassword: string, password: string) =>
    request<void>('POST', '/me/password', { current_password: currentPassword, password }),

  people: () => request<Person[]>('GET', '/people'),
  addPerson: (input: PersonInput & Confirmed) =>
    request<PersonWithPassword>('POST', '/people', input),
  updatePerson: (id: number, input: Partial<Pick<PersonInput, 'name' | 'role'>> & Confirmed) =>
    request<Person>('PATCH', `/people/${id}`, input),
  resetPerson: (id: number, input: Confirmed) =>
    request<PersonWithPassword>('POST', `/people/${id}/reset`, input),
  removePerson: (id: number, input: Confirmed) =>
    request<void>('POST', `/people/${id}/remove`, input),
}

// What's on the screen, to go back to when a save fails

export type Snapshot = [QueryKey, unknown][]

/**
 * The records on the screen, for a failure or an Undo to put back. Who's signed in is left out:
 * a slow save could fail after someone else has signed in, and would bring the last person back.
 */
export function takeSnapshot(queryClient: QueryClient): Snapshot {
  return queryClient.getQueriesData({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] })
}

/** The cache as it is now, for Undo to go back to. */
export function useSnapshot() {
  const queryClient = useQueryClient()
  return (): Snapshot => takeSnapshot(queryClient)
}
