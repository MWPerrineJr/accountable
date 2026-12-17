import { useMutation, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { AuthClient } from '@/lib/auth'
import { moveDeal } from '@/lib/pipeline'
import { isoDate } from '@/lib/periods'
import { ME_KEY } from '@/lib/me'

// Types, as the API sends them

export type Stage = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost'
export type ContactStatus = 'lead' | 'qualified' | 'customer'
export type ActivityType = 'note' | 'call' | 'email' | 'stage_change'
export type RecordType = 'organization' | 'contact' | 'deal' | 'activity'
export type Role = 'manager' | 'rep'

export type Organization = {
  id: number
  name: string
  website: string
  industry: string
  notes: string
  contacts_count: number
  open_deals_count: number
  open_pipeline: number
  updated_at: string
}

export type Contact = {
  id: number
  name: string
  email: string
  phone: string
  job_title: string
  status: ContactStatus
  organization_id: number
  organization_name: string
  updated_at: string
}

export type Deal = {
  id: number
  name: string
  organization_id: number
  organization_name: string
  contact_id: number
  contact_name: string
  stage: Stage
  furthest_stage: Stage
  value_usd: number
  term_months: number
  tcv: number
  probability: number
  close_date: string
  position: number
  created_at: string
  updated_at: string
  late: boolean
  on_board: boolean
}

export type Activity = {
  id: number
  type: ActivityType
  description: string
  occurred_at: string
  follow_up_date: string | null
  done: boolean
  contact_id: number | null
  contact_name: string | null
  deal_id: number | null
  deal_name: string | null
  organization_name: string | null
  from_stage: Stage | null
  to_stage: Stage | null
  updated_at: string
}

export type OrganizationDetail = {
  id: number
  name: string
  website: string
  industry: string
  notes: string
  updated_at: string
  contacts: Contact[]
  deals: Deal[]
}
export type ContactDetail = Contact & { deals: Deal[]; timeline: Activity[] }
export type DealDetail = Deal & { timeline: Activity[] }

export type DeletePreview = {
  record_type: RecordType
  record_id: number
  label: string
  counts: { contact: number; deal: number; activity: number }
  names: { contact: string[]; deal: string[] }
  blocked: string | null
}

export type Deletion = {
  id: number
  record_type: RecordType
  record_id: number
  label: string
  summary: string
  deleted_at: string
  days_left: number
  /** Why a restore would be refused, such as "Restore Northwind Ltd first". */
  blocked: string | null
}

export type MonthWon = { month: string; revenue: number; deals: number; in_progress: boolean }
export type StagePipeline = { stage: Stage; value: number; expected: number; count: number }

export type Dashboard = {
  today: string
  tiles: {
    won_this_month: number
    won_last_12_months: number
    deals_won_last_12_months: number
    open_pipeline: number
    open_deals: number
    expected_revenue: number
    win_rate: number | null
    won_last_90_days: number
    lost_last_90_days: number
    overdue_follow_ups: number
    oldest_overdue: string | null
  }
  months: MonthWon[]
  pipeline_by_stage: StagePipeline[]
  overdue: Activity[]
  upcoming: Activity[]
  recent: Activity[]
}

export type FunnelRow = { stage: Stage; count: number; value: number; share_to_next: number | null }
export type Funnel = {
  start: string
  end: string
  rows: FunnelRow[]
  lost_count: number
  lost_value: number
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

export type OrganizationInput = { name: string; website: string; industry: string; notes: string }
export type ContactInput = {
  name: string
  organization_id: number | null
  email: string
  phone: string
  job_title: string
  status: ContactStatus
}
export type DealInput = {
  name: string
  organization_id: number | null
  contact_id: number | null
  stage: Stage
  value_usd: number
  term_months: number
  probability: number
  close_date: string
}
export type ActivityInput = {
  type: Exclude<ActivityType, 'stage_change'>
  description: string
  occurred_at: string
  follow_up_date: string | null
  contact_id?: number
  deal_id?: number
}

export type PersonInput = { name: string; email: string; role: Role }
/** Every change to people carries the password of the manager making it (R36). */
type Confirmed = { your_password: string }

/** On an edit: the record's `updated_at` when the form opened, so a clash is refused (R31). */
type Seen = { seen_updated_at?: string }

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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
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

export const api = {
  organizations: () => request<Organization[]>('GET', '/organizations'),
  organization: (id: number) => request<OrganizationDetail>('GET', `/organizations/${id}`),
  createOrganization: (input: OrganizationInput) =>
    request<Organization>('POST', '/organizations', input),
  updateOrganization: (id: number, input: Partial<OrganizationInput> & Seen) =>
    request<Organization>('PATCH', `/organizations/${id}`, input),

  contacts: () => request<Contact[]>('GET', '/contacts'),
  contact: (id: number) => request<ContactDetail>('GET', `/contacts/${id}`),
  createContact: (input: ContactInput) => request<Contact>('POST', '/contacts', input),
  updateContact: (id: number, input: Partial<ContactInput> & Seen) =>
    request<Contact>('PATCH', `/contacts/${id}`, input),

  deals: () => request<Deal[]>('GET', '/deals'),
  deal: (id: number) => request<DealDetail>('GET', `/deals/${id}`),
  createDeal: (input: DealInput) => request<Deal>('POST', '/deals', input),
  updateDeal: (id: number, input: Partial<DealInput> & Seen) =>
    request<Deal>('PATCH', `/deals/${id}`, input),
  moveDeal: (id: number, stage: Stage, index: number) =>
    request<Deal>('POST', `/deals/${id}/move`, { stage, index }),

  createActivity: (input: ActivityInput) => request<Activity>('POST', '/activities', input),
  updateActivity: (
    id: number,
    input: Partial<Omit<ActivityInput, 'contact_id' | 'deal_id'>> & { done?: boolean } & Seen,
  ) => request<Activity>('PATCH', `/activities/${id}`, input),

  changes: () => request<{ version: number }>('GET', '/changes'),

  deletePreview: (type: RecordType, id: number) =>
    request<DeletePreview>('GET', `/deletions/preview/${type}/${id}`),
  deleteRecord: (type: RecordType, id: number) =>
    request<Deletion>('DELETE', `/${PATHS[type]}/${id}`),
  deletions: () => request<Deletion[]>('GET', '/deletions'),
  restore: (deletionId: number) => request<void>('POST', `/deletions/${deletionId}/restore`),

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

  dashboard: () => request<Dashboard>('GET', '/dashboard'),
  funnel: (start: Date, end: Date) =>
    request<Funnel>('GET', `/funnel?from=${isoDate(start)}&to=${isoDate(end)}`),
}

export const PATHS: Record<RecordType, string> = {
  organization: 'organizations',
  contact: 'contacts',
  deal: 'deals',
  activity: 'activities',
}

// Mutations that update the screen before the save

type Snapshot = [QueryKey, unknown][]

/**
 * The records on the screen, for a failure or an Undo to put back. Who's signed in is left out:
 * a slow save could fail after someone else has signed in, and would bring the last person back.
 */
function takeSnapshot(queryClient: QueryClient): Snapshot {
  return queryClient.getQueriesData({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] })
}

/** Move a deal on the board. Every total is worked out from the cached deals, so they change at once. */
export function useMoveDeal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, stage, index }: { id: number; stage: Stage; index: number }) =>
      api.moveDeal(id, stage, index),
    onMutate: async ({ id, stage, index }) => {
      await queryClient.cancelQueries({ queryKey: ['deals'], exact: true })
      const previous = queryClient.getQueryData<Deal[]>(['deals'])
      if (previous)
        queryClient.setQueryData(['deals'], moveDeal(previous, id, stage, index, new Date()))
      return { previous }
    },
    onError: (_error, _move, context) => {
      if (context?.previous) queryClient.setQueryData(['deals'], context.previous)
      toast.error("Couldn't save the move, so the card is back where it was.")
    },
    onSettled: () => queryClient.invalidateQueries(),
  })
}

function withoutFollowUp(activity: Activity, id: number): Activity {
  return activity.id === id ? { ...activity, done: true } : activity
}

/** Mark a follow-up done: it leaves the dashboard and the timelines at once. */
export function useMarkDone() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.updateActivity(id, { done: true }),
    onMutate: async (id) => {
      await queryClient.cancelQueries()
      const snapshot = takeSnapshot(queryClient)
      queryClient.setQueryData<Dashboard>(['dashboard'], (board) => {
        if (!board) return board
        const overdue = board.overdue.filter((a) => a.id !== id)
        return {
          ...board,
          overdue,
          upcoming: board.upcoming.filter((a) => a.id !== id),
          tiles: { ...board.tiles, overdue_follow_ups: overdue.length },
        }
      })
      for (const key of [['contacts'], ['deals']]) {
        queryClient.setQueriesData<{ timeline?: Activity[] }>({ queryKey: key }, (data) =>
          data && 'timeline' in data && data.timeline
            ? { ...data, timeline: data.timeline.map((a) => withoutFollowUp(a, id)) }
            : data,
        )
      }
      return { snapshot }
    },
    onError: (_error, _id, context) => {
      context?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data))
      toast.error("Couldn't mark it done. Try again.")
    },
    onSettled: () => queryClient.invalidateQueries(),
  })
}

/**
 * Undo a delete: the screen goes back to how it was just before the delete, then the restore
 * is saved. `before` is the cache as it was when the delete was confirmed.
 */
export function useUndo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ deletionId }: { deletionId: number; before: Snapshot }) =>
      api.restore(deletionId),
    onMutate: async ({ before }) => {
      await queryClient.cancelQueries()
      const snapshot = takeSnapshot(queryClient)
      before.forEach(([key, data]) => queryClient.setQueryData(key, data))
      return { snapshot }
    },
    onError: (error, _undo, context) => {
      context?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data))
      toast.error(error instanceof ApiError ? error.message : "Couldn't undo the delete.")
    },
    onSettled: () => queryClient.invalidateQueries(),
  })
}

/** The cache as it is now, for Undo to go back to. */
export function useSnapshot() {
  const queryClient = useQueryClient()
  return (): Snapshot => takeSnapshot(queryClient)
}
