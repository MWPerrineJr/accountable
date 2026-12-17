import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { loadAuth, useAuth, type AuthClient } from '@/lib/auth'
import { fakeAuth } from '@/test/render'
import { AuthGate } from './AuthGate'

vi.mock('@/lib/auth', async (original) => ({
  ...(await original<typeof import('@/lib/auth')>()),
  loadAuth: vi.fn(),
}))

function Page() {
  const { signOut } = useAuth()
  return (
    <>
      <button onClick={() => void signOut()}>The app</button>
      <input aria-label="Name" />
    </>
  )
}

/** Sign-in that the test switches on and off, as another tab or Supabase would. */
function switchable(signedIn: boolean) {
  let listener: (signedIn: boolean) => void = () => {}
  const auth: AuthClient = fakeAuth({
    onChange: (next) => {
      listener = next
      next(signedIn)
      return () => {}
    },
  })
  vi.mocked(loadAuth).mockResolvedValue(auth)
  return (...changes: boolean[]) => act(() => changes.forEach((next) => listener(next)))
}

function renderGate() {
  const queryClient = new QueryClient()
  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthGate>
        <Page />
      </AuthGate>
      <Toaster />
    </QueryClientProvider>,
  )
  return { ...result, queryClient }
}

beforeEach(() => void toast.dismiss())

test('signed in shows the app', async () => {
  switchable(true)
  renderGate()
  expect(await screen.findByText('The app')).toBeInTheDocument()
})

test('signed out shows the sign-in screen', async () => {
  switchable(false)
  renderGate()
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByText('The app')).not.toBeInTheDocument()
})

test('shows nothing until it knows', () => {
  vi.mocked(loadAuth).mockReturnValue(new Promise(() => {}))
  renderGate()
  expect(screen.queryByText('The app')).not.toBeInTheDocument()
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
})

test('signing out clears the data and the messages, so no Undo is left', async () => {
  const change = switchable(true)
  const { queryClient } = renderGate()
  await screen.findByText('The app')
  queryClient.setQueryData(['deals'], [{ id: 1 }])
  act(() => void toast('Deleted Northwind', { action: { label: 'Undo', onClick: () => {} } }))
  expect(await screen.findByText('Undo')).toBeInTheDocument()

  change(false)
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(queryClient.getQueryData(['deals'])).toBeUndefined()
  await waitFor(() => expect(screen.queryByText('Undo')).not.toBeInTheDocument())
})

test('data that arrives late from before a sign-out is gone by the next sign-in', async () => {
  const change = switchable(true)
  const { queryClient } = renderGate()
  await screen.findByText('The app')
  change(false)
  queryClient.setQueryData(['deals'], [{ id: 1 }])
  change(true)
  expect(await screen.findByText('The app')).toBeInTheDocument()
  expect(queryClient.getQueryData(['deals'])).toBeUndefined()
})

test('a change of person too quick to see still starts the app again', async () => {
  const change = switchable(true)
  renderGate()
  await userEvent.type(await screen.findByLabelText('Name'), 'Northwind')
  change(false, true)
  expect(screen.getByText('The app')).toBeInTheDocument()
  expect(screen.getByLabelText('Name')).toHaveValue('')
})

test('hearing again that someone is signed in leaves their data and their typing alone', async () => {
  const change = switchable(true)
  const { queryClient } = renderGate()
  await screen.findByText('The app')
  queryClient.setQueryData(['deals'], [{ id: 1 }])
  await userEvent.type(screen.getByLabelText('Name'), 'Northwind')
  change(true)
  expect(queryClient.getQueryData(['deals'])).toEqual([{ id: 1 }])
  expect(screen.getByLabelText('Name')).toHaveValue('Northwind')
})

test('when Accountable does not answer it says so, and can try again', async () => {
  vi.mocked(loadAuth).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  renderGate()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Couldn't reach Accountable. Check your connection.",
  )
  switchable(true)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('The app')).toBeInTheDocument()
})
