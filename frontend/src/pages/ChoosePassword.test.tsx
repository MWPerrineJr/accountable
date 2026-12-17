import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Person } from '@/api'
import { MeGate } from '@/components/MeGate'
import { arrive, fakeAuth, MANAGER, mockApi, renderWithProviders } from '@/test/render'

const NEWCOMER: Person = { ...MANAGER, name: 'Sam Ortiz', role: 'rep', must_change_password: true }
const TEMPORARY = 'Kf7m-Qz3p-Wn8x'
const CHOSEN = 'a much better one'

const refusal = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const temporary = () => screen.getByLabelText('Temporary password')
const chosen = () => screen.getByLabelText('New password')
const again = () => screen.getByLabelText('New password again')
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save password' }))

beforeEach(() => void toast.dismiss())
afterEach(() => vi.unstubAllGlobals())

/** The screen as someone new meets it: in front of the page they asked for. */
async function openScreen({
  onSave = () => new Response(null, { status: 204 }),
  signOut = async () => {},
  hasChosenAlready = () => false,
}: {
  onSave?: (body: unknown) => unknown
  signOut?: () => Promise<void>
  // Chosen without this screen hearing of it, such as in another tab.
  hasChosenAlready?: () => boolean
} = {}) {
  let hasChosen = false
  const saved = vi.fn(async (body: unknown) => {
    const answer = await onSave(body)
    if (answer instanceof Response && answer.ok) hasChosen = true
    return answer
  })
  const me = vi.fn(() => ({
    ...NEWCOMER,
    must_change_password: !(hasChosen || hasChosenAlready()),
  }))
  const fetchMock = mockApi({
    'GET /me': me,
    'POST /me/password': saved,
  })
  const result = renderWithProviders(
    <MeGate>
      <p>The page they asked for</p>
    </MeGate>,
    { auth: fakeAuth({ signOut }) },
  )
  await screen.findByRole('heading', { level: 1, name: 'Choose your password' })
  return { ...result, me, saved, fetchMock }
}

async function fill(password = CHOSEN, repeated = password) {
  await userEvent.type(temporary(), TEMPORARY)
  await userEvent.type(chosen(), password)
  await userEvent.type(again(), repeated)
}

test('three labeled password fields that password managers can tell apart', async () => {
  await openScreen()
  const expected: [HTMLElement, string][] = [
    [temporary(), 'current-password'],
    [chosen(), 'new-password'],
    [again(), 'new-password'],
  ]
  for (const [field, autocomplete] of expected) {
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', autocomplete)
    expect(field).toHaveValue('')
  }
  expect(screen.getByText('At least 8 characters.')).toBeInTheDocument()
  expect(chosen()).toHaveAccessibleDescription('At least 8 characters.')
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
})

test('after choosing, the page they asked for opens and no password is kept', async () => {
  const { saved, queryClient } = await openScreen()
  await fill()
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
  expect(saved).toHaveBeenCalledExactlyOnceWith({ current_password: TEMPORARY, password: CHOSEN })
  expect(screen.queryByLabelText('Temporary password')).not.toBeInTheDocument()

  const kept = JSON.stringify([
    queryClient.getQueriesData({}),
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
    { ...localStorage },
    { ...sessionStorage },
  ])
  expect(kept).not.toContain(TEMPORARY)
  expect(kept).not.toContain(CHOSEN)
})

test('the page opens even if who they are cannot be read again', async () => {
  let isDown = false
  const { fetchMock } = await openScreen({
    onSave: () => {
      isDown = true
      return new Response(null, { status: 204 })
    },
  })
  const answer = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (input, init) => {
    if (isDown) throw new TypeError('Failed to fetch')
    return answer(input, init)
  })
  await fill()
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
})

test('two that differ say so under the second, and nothing is sent', async () => {
  const { saved } = await openScreen()
  await fill(CHOSEN, 'a much better two')
  await save()
  expect(await screen.findByText("The passwords don't match.")).toBeInTheDocument()
  expect(again()).toHaveAccessibleDescription("The passwords don't match.")
  expect(again()).toBeInvalid()
  expect(again()).toHaveFocus()

  // Putting it right in the first box counts too.
  await userEvent.clear(chosen())
  await userEvent.type(chosen(), 'a much better two')
  await waitFor(() =>
    expect(screen.queryByText("The passwords don't match.")).not.toBeInTheDocument(),
  )
  expect(saved).not.toHaveBeenCalled()
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
})

test('the passwords are needed', async () => {
  const { saved } = await openScreen()
  await userEvent.type(temporary(), '  ')
  await save()
  await waitFor(() => expect(temporary()).toHaveAccessibleDescription('Required.'))
  expect(chosen()).toHaveAccessibleDescription('Required. At least 8 characters.')
  expect(saved).not.toHaveBeenCalled()
})

test.each([
  ['current_password', 'Temporary password', 'Wrong password.'],
  ['password', 'New password', 'Choose a longer or less common password.'],
])(
  "the server's message about %s shows under its field, and what was typed stays",
  async (name, label, message) => {
    await openScreen({
      onSave: () => refusal(422, { detail: 'Check the fields.', errors: { [name]: message } }),
    })
    await fill()
    await save()
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(new RegExp(`^${message}`))
    expect(screen.getByLabelText(label)).toBeInvalid()
    expect(temporary()).toHaveValue(TEMPORARY)
    expect(chosen()).toHaveValue(CHOSEN)
    expect(again()).toHaveValue(CHOSEN)
    expect(screen.getByRole('button', { name: 'Save password' })).toBeEnabled()
  },
)

test('a message about no one field is read out above the button, and goes on the next try', async () => {
  const message = "Couldn't reach the sign-in service. Try again in a moment."
  const answers = [refusal(503, { detail: message }), new Response(null, { status: 204 })]
  await openScreen({ onSave: () => answers.shift() })
  await fill()
  await save()
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.getAllByText(message)).toHaveLength(1) // and not in a toast as well
  expect(temporary()).toHaveValue(TEMPORARY)
  expect(chosen()).toHaveValue(CHOSEN)
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
})

test('if the answer is lost after the password was saved, the app opens', async () => {
  let isSaved = false
  const { saved } = await openScreen({
    hasChosenAlready: () => isSaved,
    onSave: () => {
      isSaved = true
      throw new TypeError('Failed to fetch')
    },
  })
  await fill()
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
  expect(saved).toHaveBeenCalledOnce()
})

test('a refusal because they chose in another tab opens the app', async () => {
  let isElsewhere = false
  await openScreen({
    hasChosenAlready: () => isElsewhere,
    onSave: () =>
      refusal(422, { detail: 'Check.', errors: { current_password: 'Wrong password.' } }),
  })
  isElsewhere = true
  await fill()
  await save()
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
})

test('after an ordinary refusal it asks who they are, and the screen stays as it was', async () => {
  const { me, queryClient } = await openScreen({
    onSave: () =>
      refusal(422, { detail: 'Check.', errors: { current_password: 'Wrong password.' } }),
  })
  await fill()
  await save()
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2))
  await arrive(queryClient, ['deals'], []) // long enough for the answer to reach the page
  expect(screen.getByText('Wrong password.')).toBeInTheDocument()
  expect(temporary()).toHaveValue(TEMPORARY)
  expect(chosen()).toHaveValue(CHOSEN)
  expect(again()).toHaveValue(CHOSEN)
})

test('it cannot be saved twice', async () => {
  let finish: (answer: Response) => void = () => {}
  const { saved } = await openScreen({
    onSave: () => new Promise<Response>((resolve) => (finish = resolve)),
  })
  await fill()
  await userEvent.dblClick(screen.getByRole('button', { name: 'Save password' }))
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  await userEvent.type(again(), '{Enter}')
  expect(saved).toHaveBeenCalledOnce()
  finish(new Response(null, { status: 204 }))
  expect(await screen.findByText('The page they asked for')).toBeInTheDocument()
  expect(saved).toHaveBeenCalledOnce()
})

test('a slow save never opens the app for someone else who has signed in since', async () => {
  let finish: (answer: Response) => void = () => {}
  const { queryClient, fetchMock } = await openScreen({
    onSave: () => new Promise<Response>((resolve) => (finish = resolve)),
  })
  await fill()
  await save()
  const other: Person = { ...NEWCOMER, id: 2, name: 'Ann Lee' }
  await arrive(queryClient, ['me'], other)
  fetchMock.mockImplementation(() => new Promise(() => {})) // asking who they are stays open
  finish(new Response(null, { status: 204 }))
  await arrive(queryClient, ['deals'], [])
  expect(queryClient.getQueryData(['me'])).toEqual(other)
  expect(screen.queryByText('The page they asked for')).not.toBeInTheDocument()
})

test('Sign out leaves without choosing', async () => {
  const signOut = vi.fn(async () => {})
  const { saved } = await openScreen({ signOut })
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(signOut).toHaveBeenCalledOnce()
  expect(saved).not.toHaveBeenCalled()
})
