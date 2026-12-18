import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { DeletePreview } from '@/crm/api'
import { Toaster } from '@/components/ui/sonner'
import { DeleteDialog, describeNames, describeTaken } from './DeleteDialog'

function preview(extra: Partial<DeletePreview> = {}): DeletePreview {
  return {
    record_type: 'organization',
    record_id: 7,
    label: 'Northwind Ltd',
    counts: { contact: 4, deal: 2, activity: 31 },
    names: { contact: ['Ann Lee', 'Bob Ray', 'Cy Diaz'], deal: ['Alpha', 'Beta'] },
    blocked: null,
    ...extra,
  }
}

describe('wording', () => {
  test('counts, plural', () => {
    expect(describeTaken({ contact: 4, deal: 2, activity: 31 })).toBe(
      'Also deletes 4 contacts, 2 deals and 31 activities.',
    )
  })

  test('counts, singular and some missing', () => {
    expect(describeTaken({ contact: 1, deal: 0, activity: 1 })).toBe(
      'Also deletes 1 contact and 1 activity.',
    )
    expect(describeTaken({ contact: 0, deal: 1, activity: 0 })).toBe('Also deletes 1 deal.')
  })

  test('nothing else', () => {
    expect(describeTaken({ contact: 0, deal: 0, activity: 0 })).toBe('Nothing else goes with it.')
  })

  test('the first few names', () => {
    expect(describeNames(preview())).toBe(
      'Including Ann Lee, Bob Ray, Cy Diaz, Alpha, Beta and 1 more.',
    )
    expect(
      describeNames(
        preview({
          counts: { contact: 0, deal: 1, activity: 3 },
          names: { contact: [], deal: ['Alpha'] },
        }),
      ),
    ).toBe('Including Alpha.')
    expect(describeNames(preview({ names: { contact: [], deal: [] } }))).toBeNull()
  })
})

type Reply = { status: number; body?: unknown }

function fakeApi(replies: Record<string, Reply>) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push(key)
      const reply = replies[key] ?? { status: 404, body: { detail: 'Not found' } }
      return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

function Page({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <DeleteDialog
      type="organization"
      id={7}
      open={open}
      onOpenChange={setOpen}
      onDeleted={onDeleted}
    />
  )
}

function show(onDeleted = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <Page onDeleted={onDeleted} />
      <Toaster />
    </QueryClientProvider>,
  )
  return onDeleted
}

afterEach(() => vi.unstubAllGlobals())

describe('DeleteDialog', () => {
  test('deletes on confirm and offers Undo', async () => {
    const calls = fakeApi({
      'GET /api/deletions/preview/organization/7': { status: 200, body: preview() },
      'DELETE /api/organizations/7': {
        status: 200,
        body: {
          id: 3,
          record_type: 'organization',
          record_id: 7,
          label: 'Northwind Ltd',
          summary: '',
          deleted_at: '',
          deleted_by: null,
          days_left: 30,
        },
      },
      'POST /api/deletions/3/restore': { status: 204 },
    })
    const onDeleted = show()
    expect(
      await screen.findByText('Also deletes 4 contacts, 2 deals and 31 activities.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Delete Northwind Ltd?' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalled())
    expect(calls).toContain('DELETE /api/organizations/7')
    expect(await screen.findByText('Deleted Northwind Ltd')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(calls).toContain('POST /api/deletions/3/restore'))
  })

  test('a blocked delete shows its message and no Delete button', async () => {
    const message =
      'Jane Doe is the main contact on 1 deal at Contoso. Give it a new main contact first.'
    fakeApi({
      'GET /api/deletions/preview/organization/7': {
        status: 200,
        body: preview({ blocked: message }),
      },
    })
    show()
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })
})
