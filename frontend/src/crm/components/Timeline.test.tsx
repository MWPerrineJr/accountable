import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addDays, subDays } from 'date-fns'
import { toast } from 'sonner'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Activity } from '@/crm/api'
import { formatDate } from '@/lib/format'
import { isoDate } from '@/lib/periods'
import { mockApi, renderWithProviders } from '@/test/render'
import { Timeline } from './Timeline'

// The API sends UTC. The entry shows and edits in the browser's own zone.
const HALF_PAST_TEN = new Date(2026, 11, 1, 10, 30).toISOString()

function activity(extra: Partial<Activity> = {}): Activity {
  return {
    id: 5,
    type: 'call',
    description: 'Rang Ann about the renewal',
    occurred_at: HALF_PAST_TEN,
    follow_up_date: null,
    done: false,
    contact_id: 3,
    contact_name: 'Ann Lee',
    deal_id: null,
    deal_name: null,
    organization_name: 'Northwind Ltd',
    from_stage: null,
    to_stage: null,
    created_by: 'Dana Lee',
    updated_at: '2026-11-02T09:00:00Z',
    ...extra,
  }
}

const daysFromToday = (days: number) => isoDate(addDays(new Date(), days))

// Sonner keeps its toasts between tests and replays them into the next Toaster.
afterEach(() => {
  toast.dismiss()
  vi.unstubAllGlobals()
})

/** The request bodies sent for a key such as 'POST /activities'. */
function bodiesFor(fetchMock: ReturnType<typeof mockApi>, key: string): unknown[] {
  return fetchMock.mock.calls
    .filter(
      ([url, init]) => `${init?.method ?? 'GET'} ${String(url)}` === key.replace(' ', ' /api'),
    )
    .map(([, init]) => JSON.parse(String(init?.body)))
}

describe('Timeline', () => {
  test('says so when nothing is logged yet', () => {
    mockApi({})
    renderWithProviders(<Timeline entries={[]} contactId={3} />)
    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument()
    expect(
      screen.getByText('Nothing logged yet. Log a call, email or note above.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Log activity' })).toBeInTheDocument()
  })

  test('each entry with its type, who logged it, description and time; stage changes have no menu', () => {
    mockApi({})
    renderWithProviders(
      <Timeline
        entries={[
          activity({ id: 9, type: 'stage_change', description: 'Moved from New to Qualified' }),
          activity({
            id: 8,
            type: 'email',
            description: 'Sent the proposal',
            created_by: 'Sam Ortiz',
          }),
          activity({ id: 7, type: 'note', description: 'Prefers calls', created_by: null }),
        ]}
        dealId={4}
      />,
    )
    const entries = screen.getAllByTestId('timeline-entry')
    expect(entries.map((e) => within(e).getAllByRole('paragraph')[0].textContent)).toEqual([
      'Stage change · Dana Lee',
      'Email · Sam Ortiz',
      'Note',
    ])
    expect(entries[0]).toHaveTextContent('Moved from New to Qualified')
    expect(within(entries[0]).getByText('1 Dec 2026')).toHaveAttribute('datetime', HALF_PAST_TEN)
    expect(within(entries[0]).queryByRole('button')).not.toBeInTheDocument()
    expect(
      within(entries[1]).getByRole('button', { name: 'Actions for Sent the proposal' }),
    ).toBeInTheDocument()
  })

  test("a contact's timeline links each deal's activity to its deal", () => {
    mockApi({})
    const entries = [activity({ deal_id: 4, deal_name: 'Northwind renewal' })]
    renderWithProviders(<Timeline entries={entries} contactId={3} />)
    expect(screen.getByRole('link', { name: 'Northwind renewal' })).toHaveAttribute(
      'href',
      '/deals/4',
    )
  })

  test("a deal's timeline doesn't link to the deal itself", () => {
    mockApi({})
    const entries = [activity({ deal_id: 4, deal_name: 'Northwind renewal' })]
    renderWithProviders(<Timeline entries={entries} dealId={4} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('Log activity', () => {
  test('logs a call on a contact, then clears the description', async () => {
    const fetchMock = mockApi({
      'POST /activities': (body: unknown) => ({ id: 20, ...(body as object) }),
    })
    renderWithProviders(<Timeline entries={[]} contactId={3} />)
    const form = screen.getByRole('form', { name: 'Log activity' })
    await userEvent.click(within(form).getByRole('radio', { name: 'Call' }))
    const description = within(form).getByRole('textbox', { name: /What happened/ })
    await userEvent.type(description, 'Rang Ann')
    await userEvent.click(within(form).getByRole('button', { name: 'Log activity' }))

    await waitFor(() => expect(description).toHaveValue(''))
    const [body] = bodiesFor(fetchMock, 'POST /activities')
    expect(body).toMatchObject({ type: 'call', description: 'Rang Ann', follow_up_date: null })
    expect(body).toHaveProperty('contact_id', 3)
    expect(body).not.toHaveProperty('deal_id')
    expect(within(form).getByRole('radio', { name: 'Call' })).toBeChecked()
  })

  test('logs on a deal, with a follow-up date', async () => {
    const fetchMock = mockApi({ 'POST /activities': { id: 21 } })
    renderWithProviders(<Timeline entries={[]} dealId={4} />)
    const form = screen.getByRole('form', { name: 'Log activity' })
    await userEvent.type(within(form).getByRole('textbox', { name: /What happened/ }), 'Note it')
    fireEvent.change(within(form).getByLabelText('Follow up on (optional)'), {
      target: { value: '2027-01-15' },
    })
    await userEvent.click(within(form).getByRole('button', { name: 'Log activity' }))

    await waitFor(() => expect(bodiesFor(fetchMock, 'POST /activities')).toHaveLength(1))
    const [body] = bodiesFor(fetchMock, 'POST /activities')
    expect(body).toMatchObject({ type: 'note', follow_up_date: '2027-01-15', deal_id: 4 })
    expect(body).not.toHaveProperty('contact_id')
  })

  test('a description is required', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Timeline entries={[]} contactId={3} />)
    const form = screen.getByRole('form', { name: 'Log activity' })
    await userEvent.type(within(form).getByRole('textbox', { name: /What happened/ }), '   ')
    await userEvent.click(within(form).getByRole('button', { name: 'Log activity' }))
    expect(await within(form).findByText('Required.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('a failed save keeps what was typed and says why', async () => {
    mockApi({})
    renderWithProviders(<Timeline entries={[]} contactId={3} />)
    const form = screen.getByRole('form', { name: 'Log activity' })
    const description = within(form).getByRole('textbox', { name: /What happened/ })
    await userEvent.type(description, 'Rang Ann')
    await userEvent.click(within(form).getByRole('button', { name: 'Log activity' }))
    expect(await screen.findByText('Not found')).toBeInTheDocument()
    expect(description).toHaveValue('Rang Ann')
  })
})

async function openMenu(item: 'Edit' | 'Delete', description: string) {
  await userEvent.click(screen.getByRole('button', { name: `Actions for ${description}` }))
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

describe('Edit and delete', () => {
  test('edits an activity', async () => {
    const fetchMock = mockApi({ 'PATCH /activities/5': { id: 5 } })
    renderWithProviders(
      <Timeline entries={[activity({ follow_up_date: '2027-01-15' })]} contactId={3} />,
    )
    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    const description = within(dialog).getByRole('textbox', { name: /What happened/ })
    expect(description).toHaveValue('Rang Ann about the renewal')
    expect(within(dialog).getByLabelText('When')).toHaveValue('2026-12-01T10:30')
    expect(within(dialog).getByLabelText('Follow up on')).toHaveValue('2027-01-15')
    expect(within(dialog).getByRole('radio', { name: 'Call' })).toBeChecked()

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Email' }))
    await userEvent.clear(description)
    await userEvent.type(description, 'Emailed Ann')
    fireEvent.change(within(dialog).getByLabelText('Follow up on'), { target: { value: '' } })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(bodiesFor(fetchMock, 'PATCH /activities/5')).toEqual([
      {
        type: 'email',
        description: 'Emailed Ann',
        // Not touched, so the same moment goes back.
        occurred_at: HALF_PAST_TEN,
        follow_up_date: null,
        seen_updated_at: '2026-11-02T09:00:00Z',
      },
    ])
  })

  test('a new time goes back as the browser shows it', async () => {
    const fetchMock = mockApi({ 'PATCH /activities/5': { id: 5 } })
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    fireEvent.change(within(dialog).getByLabelText('When'), {
      target: { value: '2026-12-02T09:15' },
    })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(bodiesFor(fetchMock, 'PATCH /activities/5')).toEqual([
        expect.objectContaining({ occurred_at: '2026-12-02T09:15' }),
      ]),
    )
  })

  test('an edit that fails keeps the dialog open with the reason', async () => {
    mockApi({})
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not found')
    expect(screen.getByRole('dialog', { name: 'Edit activity' })).toBeInTheDocument()
  })

  test.each([
    ['occurred_at', 'Check the date.'],
    ['follow_up_date', 'Input should be a valid date'],
  ])('a refused %s says why under the field, in both forms', async (field, message) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify({ errors: { [field]: message } }), { status: 422 }),
      ),
    )
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    const log = screen.getByRole('form', { name: 'Log activity' })
    await userEvent.type(within(log).getByRole('textbox', { name: /What happened/ }), 'Rang')
    await userEvent.click(within(log).getByRole('button', { name: 'Log activity' }))
    expect(await within(log).findByText(message)).toBeInTheDocument()

    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(message)).toBeInTheDocument()
  })

  test('an edit needs a description', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    await userEvent.clear(within(dialog).getByRole('textbox', { name: /What happened/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('Cancel closes the edit without saving', async () => {
    const fetchMock = mockApi({})
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    await openMenu('Edit', 'Rang Ann about the renewal')
    const dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('Delete asks first, and Cancel keeps it', async () => {
    mockApi({
      'GET /deletions/preview/activity/5': {
        record_type: 'activity',
        record_id: 5,
        label: 'Rang Ann about the renewal',
        counts: { contact: 0, deal: 0, activity: 0 },
        names: { contact: [], deal: [] },
        blocked: null,
      },
    })
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    await openMenu('Delete', 'Rang Ann about the renewal')
    expect(
      await screen.findByRole('heading', { name: 'Delete Rang Ann about the renewal?' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByText('Rang Ann about the renewal')).toBeInTheDocument()
  })
})

describe('Follow-ups', () => {
  test('no follow-up, no checkbox', () => {
    mockApi({})
    renderWithProviders(<Timeline entries={[activity()]} contactId={3} />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  test('an overdue follow-up says how late it is, and ticking it marks it done', async () => {
    const due = isoDate(subDays(new Date(), 3))
    const fetchMock = mockApi({ 'PATCH /activities/5': { id: 5, done: true } })
    renderWithProviders(<Timeline entries={[activity({ follow_up_date: due })]} contactId={3} />)
    const box = screen.getByRole('checkbox', {
      name: 'Follow-up done: Rang Ann about the renewal',
    })
    expect(box).not.toBeChecked()
    const label = box.closest('label')!
    expect(label).toHaveTextContent(`Follow up ${formatDate(due)} · 3 days late`)
    expect(label).toHaveClass('text-alert-text')

    await userEvent.click(box)
    await waitFor(() =>
      expect(bodiesFor(fetchMock, 'PATCH /activities/5')).toEqual([{ done: true }]),
    )
  })

  test('an upcoming follow-up is not shown as late', () => {
    mockApi({})
    const due = daysFromToday(1)
    renderWithProviders(<Timeline entries={[activity({ follow_up_date: due })]} contactId={3} />)
    const label = screen.getByRole('checkbox').closest('label')!
    expect(label).toHaveTextContent(`Follow up ${formatDate(due)} · Tomorrow`)
    expect(label).not.toHaveClass('text-alert-text')
  })

  test('unticking a done follow-up reopens it', async () => {
    const due = isoDate(subDays(new Date(), 3))
    const fetchMock = mockApi({ 'PATCH /activities/5': { id: 5, done: false } })
    renderWithProviders(
      <Timeline entries={[activity({ follow_up_date: due, done: true })]} contactId={3} />,
    )
    const box = screen.getByRole('checkbox')
    expect(box).toBeChecked()
    expect(box.closest('label')).toHaveTextContent(`Followed up (${formatDate(due)})`)
    expect(box.closest('label')).not.toHaveClass('text-alert-text')

    await userEvent.click(box)
    await waitFor(() =>
      expect(bodiesFor(fetchMock, 'PATCH /activities/5')).toEqual([{ done: false }]),
    )
  })

  test('a reopen that fails says why', async () => {
    mockApi({})
    renderWithProviders(
      <Timeline
        entries={[activity({ follow_up_date: daysFromToday(-1), done: true })]}
        contactId={3}
      />,
    )
    await userEvent.click(screen.getByRole('checkbox'))
    expect(await screen.findByText('Not found')).toBeInTheDocument()
  })
})
